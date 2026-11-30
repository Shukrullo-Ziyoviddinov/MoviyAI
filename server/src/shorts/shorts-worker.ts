import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { Short, ShortsJob, ShortsLock, ShortsSourceDeletion } from './shorts.model.js';
import { withShortVideo, fingerprintVideo } from './shorts-media.js';
import { publishUniqueShort } from './shorts-publisher.js';
import { uploadShort, removeShort } from './shorts-storage.js';
import { resolveShortMovie } from './shorts-movie.js';
import { releaseShortsSource } from './shorts-source-cleanup.js';
import { drainShortsSourceDeletions } from './shorts-source-deletion.js';
import { findPublishedReservation } from './shorts-publication.js';
import { Movie } from '../models/Movie.js';
import type { MovieSearchResult } from '../ai/types/movie-search.types.js';
import type { ShortsSource } from './shorts-source.js';

let running = false, timer: ReturnType<typeof setInterval> | undefined;
async function cleanReserved(job: { _id: string; token?: string | null; reservedVideoKey?: string | null; reservedThumbnailKey?: string | null }, signal: AbortSignal) {
  for (const key of [job.reservedVideoKey, job.reservedThumbnailKey]) {
    if (key && !await Short.exists({ $or: [{ videoKey: key }, { thumbnailKey: key }] })) await removeShort(key, signal);
  }
  await ShortsJob.updateOne({ _id: job._id, token: job.token }, { $unset: { reservedVideoKey: '', reservedThumbnailKey: '' } });
}
export async function runShortsOnce() {
  if (running) return;
  running = true;
  const token = randomUUID(), controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 300000); deadline.unref();
  let beat: ReturnType<typeof setInterval> | undefined;
  try {
    await Promise.all([Short.init(), ShortsJob.init(), ShortsLock.init(), ShortsSourceDeletion.init()]);
    try { await ShortsLock.updateOne({ _id: 'writer', until: { $lte: new Date() } }, { $set: { token, until: new Date(Date.now() + 360000) } }, { upsert: true }); }
    catch (error) { if ((error as { code?: number }).code === 11000) return; throw error; }
    beat = setInterval(() => { void ShortsLock.updateOne({ _id: 'writer', token }, { $set: { until: new Date(Date.now() + 360000) } }).then(result => { if (!result.matchedCount) controller.abort(); }).catch(() => controller.abort()); }, 30000); beat.unref();
    // Earlier published jobs may predate temporary-source cleanup tracking.
    await ShortsJob.updateMany({ status: { $in: ['completed', 'duplicate'] }, 'source.kind': 'r2', 'source.key': /^videoimport\//,
      sourceCleanupReviewedAt: null }, { $set: { sourceCleanupPending: true, sourceCleanupReviewedAt: new Date() } });
    // Cleanup is separately durable: a failed source DELETE never republishes a Short.
    for (const ready of await ShortsJob.find({ status: { $in: ['completed', 'duplicate'] }, sourceCleanupPending: true,
      $or: [{ sourceCleanupNextAt: { $lte: new Date() } }, { sourceCleanupNextAt: { $exists: false } }] }).limit(5).lean()) {
      try {
        if (ready.shortId && await releaseShortsSource(ready.source as ShortsSource, ready.shortId, controller.signal)) await ShortsJob.updateOne({ _id: ready._id }, { $set: { sourceCleanupPending: false, sourceCleanupAttempts: 0 } });
        else await ShortsJob.updateOne({ _id: ready._id }, { $set: { sourceCleanupNextAt: new Date(Date.now() + 30000) } });
      } catch {
        const attempts = (ready.sourceCleanupAttempts ?? 0) + 1;
        const delayMs = Math.min(3600000, 30000 * 2 ** Math.min(attempts - 1, 7));
        await ShortsJob.updateOne({ _id: ready._id }, { $set: { sourceCleanupAttempts: attempts, sourceCleanupNextAt: new Date(Date.now() + delayMs) } });
        console.warn('[SHORTS]', { event: 'source-cleanup-pending', jobId: ready._id, attempts, delayMs });
      }
    }
    controller.signal.throwIfAborted();
    const job = await ShortsJob.findOneAndUpdate({ manualDirect: { $ne: true }, status: { $in: ['pending', 'retry', 'processing'] }, nextAttemptAt: { $lte: new Date() }, leaseUntil: { $lte: new Date() } },
      { $set: { status: 'processing', token, leaseUntil: new Date(Date.now() + 360000) }, $inc: { attempts: 1 } }, { sort: { createdAt: 1 }, returnDocument: 'after' }).lean();
    if (!job) return;
    const own = { _id: job._id, token }, signal = controller.signal;
    try {
      // A crash between Short publication and job completion must not force a
      // second download or hold a source that the user already deleted.
      const published = await findPublishedReservation(job);
      if (published) {
        await ShortsJob.updateOne(own, { $set: { status: 'completed', shortId: published._id, error: '', sourceCleanupPending: !job.manual, sourceCleanupReviewedAt: new Date() } });
        if (job.source.kind === 'r2') await drainShortsSourceDeletions(job.source.key).catch(() => {});
        console.info('[SHORTS]', { event: 'publication-recovered', jobId: job._id, shortId: published._id });
        return;
      }
      // A crashed upload is reserved in MongoDB, so its independent keys can be recovered.
      await cleanReserved(job, signal);
      const movie = job.movie as MovieSearchResult;
      const movieId = job.manual ? job.manualMovieId : await resolveShortMovie(movie);
      if (!movieId) {
        await ShortsJob.updateOne(own, { $set: { status: 'retry', leaseUntil: new Date(0), nextAttemptAt: new Date(Date.now() + 60000), error: 'CATALOG_PENDING' }, $inc: { attempts: -1 } });
        console.info('[SHORTS]', { event: 'catalog-pending', jobId: job._id });
        return;
      }
      const catalogue = await Movie.findOne({ id: movieId }).select('title description').lean();
      if (!catalogue) throw Error('SHORTS_MOVIE_MISSING');
      await withShortVideo(job.source as ShortsSource, signal, async (video, directory) => {
        let print: Awaited<ReturnType<typeof fingerprintVideo>>;
        const result = await publishUniqueShort({ hash: video.sha256, duration: video.metadata.durationSeconds, movieId: movieId! }, {
          async exact(hash) { return (await Short.findOne({ fileHash: hash }).select('_id').lean())?._id ?? null; },
          async fingerprint() { print = await fingerprintVideo(video.filePath, directory, video.metadata.durationSeconds, signal); return print.frames; },
          async *candidates() {
            const cursor = Short.find({ movieId, fingerprintVersion: 1, duration: { $gte: video.metadata.durationSeconds * 0.96 - 0.6, $lte: video.metadata.durationSeconds * 1.04 + 0.6 } }).select('duration frames fingerprintVersion').lean().cursor();
            try { for await (const other of cursor) { signal.throwIfAborted(); yield { id: other._id, duration: other.duration, frames: other.frames as { time: number; hash: string }[], fingerprintVersion: other.fingerprintVersion }; } }
            finally { await cursor.close(); }
          },
          async write(frames) {
            const key = `shorts/${video.sha256}/video.${video.metadata.mimeType === 'video/webm' ? 'webm' : 'mp4'}`, posterKey = `shorts/${video.sha256}/poster.jpg`;
            const shortId = new Types.ObjectId().toHexString();
            await ShortsJob.updateOne(own, { $set: { reservedVideoKey: key, reservedThumbnailKey: posterKey } });
            signal.throwIfAborted();
            await uploadShort(key, video.filePath, video.metadata.sizeBytes, video.metadata.mimeType, signal);
            await uploadShort(posterKey, print.poster, print.posterSize, 'image/jpeg', signal);
            signal.throwIfAborted();
            await Short.updateOne({ fileHash: video.sha256 }, { $setOnInsert: { _id: shortId, fileHash: video.sha256, movieId, title: job.manual ? job.presentation!.title : catalogue.title.uz ?? movie.titleUz ?? movie.title,
              description: job.manual ? job.presentation?.description ?? '' : catalogue.description?.uz?.text ?? movie.details?.synopsis.value ?? '', videoKey: key, thumbnailKey: posterKey, duration: video.metadata.durationSeconds,
              width: video.metadata.width, height: video.metadata.height, frames, fingerprintVersion: 1, status: 'ready' } }, { upsert: true });
            return shortId;
          },
        });
        await ShortsJob.updateOne(own, { $set: { status: result.status === 'created' ? 'completed' : 'duplicate', shortId: result.id, error: '', sourceCleanupPending: !job.manual, sourceCleanupReviewedAt: new Date() } });
        console.info('[SHORTS]', { event: result.status, movieId, shortId: result.id });
        if (job.source.kind === 'r2') await drainShortsSourceDeletions(job.source.key).catch(() => {});
      });
    } catch (error) {
      const code = (error as { code?: string }).code;
      let cleaned = false;
      try { const current = await ShortsJob.findOne(own).lean(); if (current) await cleanReserved(current, AbortSignal.timeout(30000)); cleaned = true; } catch { /* Durable reservation will be retried. */ }
      const permanent = job.manual && ['VIDEO_TOO_LONG', 'VIDEO_TOO_LARGE', 'INVALID_ARTIFACT', 'INVALID_METADATA', 'SHORTS_SIZE_LIMIT'].includes(code ?? (error as Error).message);
      await ShortsJob.updateOne(own, { $set: { status: (job.attempts >= 8 || permanent) && cleaned ? 'failed' : 'retry', leaseUntil: new Date(0), nextAttemptAt: new Date(Date.now() + Math.min(3600000, 30000 * 2 ** job.attempts)), error: typeof code === 'string' ? code.slice(0, 80) : 'SHORTS_PROCESSING_FAILED' } });
      console.warn('[SHORTS]', { event: 'retry', jobId: job._id, attempt: job.attempts, code: code ?? 'SHORTS_PROCESSING_FAILED' });
      if (job.source.kind === 'r2') await drainShortsSourceDeletions(job.source.key).catch(() => {});
    }
  } catch { console.warn('[SHORTS]', { event: 'worker-unavailable' }); }
  finally { clearTimeout(deadline); clearInterval(beat); await ShortsLock.updateOne({ _id: 'writer', token }, { $set: { until: new Date(0) } }).catch(() => {}); running = false; }
}
export function startShortsWorker() { if (timer) return; timer = setInterval(() => { void runShortsOnce(); }, 10000); timer.unref(); void runShortsOnce(); }
