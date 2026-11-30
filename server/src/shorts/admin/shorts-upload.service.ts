import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Types } from 'mongoose';
import { S3Client, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getR2Client } from '../../services/r2.service.js';
import { env } from '../../config/env.js';
import { Movie } from '../../models/Movie.js';
import { Short, ShortsJob } from '../shorts.model.js';
import { runShortsOnce } from '../shorts-worker.js';
import { editShortSchema, parseAdminShort } from './shorts-admin.validation.js';

export const shortUploadSchema = editShortSchema.extend({
  size: z.number().int().min(1).max(80 * 1024 * 1024),
  type: z.enum(['video/mp4', 'video/webm', 'video/quicktime']),
  duration: z.number().finite().nonnegative().default(0),
}).strict();
const uploadIdSchema = z.string().regex(/^[a-f0-9]{64}$/);
const fail = (message: string, status = 400) => Object.assign(new Error(message), { status });
/** Presigning without a body must not sign the checksum of an empty body. */
export function createShortUploadSigner(client: S3Client) {
  const signer = new S3Client({ region: client.config.region, endpoint: client.config.endpoint,
    credentials: client.config.credentials, requestChecksumCalculation: 'WHEN_REQUIRED' });
  return (key: string, type: string, size: number, bucket = env.r2Bucket) => getSignedUrl(signer,
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: type, ContentLength: size }), { expiresIn: 300 });
}
let signUpload: ReturnType<typeof createShortUploadSigner> | undefined;
const storage = {
  sign: (key: string, type: string, size: number) => (signUpload ??= createShortUploadSigner(getR2Client()))(key, type, size),
  head: (key: string) => getR2Client().send(new HeadObjectCommand({ Bucket: env.r2Bucket, Key: key }), { abortSignal: AbortSignal.timeout(15000) }),
  remove: (key: string) => getR2Client().send(new DeleteObjectCommand({ Bucket: env.r2Bucket, Key: key }), { abortSignal: AbortSignal.timeout(15000) }),
};

export async function reserveShortUpload(input: unknown, media = storage) {
  const data = parseAdminShort(shortUploadSchema, input);
  if (!await Movie.exists({ id: data.movieId })) throw fail('Biriktiriladigan kino topilmadi.');
  const id = randomBytes(32).toString('hex');
  const key = `shorts/${id}/video.${data.type === 'video/webm' ? 'webm' : data.type === 'video/quicktime' ? 'mov' : 'mp4'}`;
  const url = await media.sign(key, data.type, data.size);
  await ShortsJob.create({ _id: id, shortId: new Types.ObjectId().toHexString(), manual: true, manualDirect: true, manualDuration: data.duration, manualMovieId: data.movieId, movie: {},
    source: { kind: 'r2', key }, presentation: { title: data.title, description: data.description },
    uploadSize: data.size, uploadType: data.type, uploadExpiresAt: new Date(Date.now() + 3600000), status: 'uploading' });
  return { id, url };
}

export async function finishShortUpload(rawId: unknown, media = storage, wake = runShortsOnce) {
  const id = parseAdminShort(uploadIdSchema, rawId);
  const job = await ShortsJob.findOne({ _id: id, manual: true }).lean();
  if (!job) throw fail('Yuklash topilmadi.', 404);
  if (job.manualDirect) return publishManualUpload(job, media);
  if (job.status !== 'uploading') return shortUploadStatus(id);
  if (!job.uploadExpiresAt || job.uploadExpiresAt.getTime() <= Date.now()) throw fail('Yuklash vaqti tugagan. Videoni qayta tanlang.');
  const object = await media.head(job.source.key);
  if (object.ContentLength !== job.uploadSize || object.ContentType !== job.uploadType) throw fail('Yuklangan video hajmi yoki formati mos emas.');
  await ShortsJob.updateOne({ _id: id, manual: true, status: 'uploading', uploadExpiresAt: { $gt: new Date() } }, { $set: { status: 'pending', nextAttemptAt: new Date() } });
  void wake().catch(() => console.warn('[SHORTS]', { event: 'manual-wake-pending' }));
  return shortUploadStatus(id);
}

/** Admin uploads publish their own unique reservation, never a content hash or AI job. */
async function publishManualUpload(job: { _id: string; shortId?: string | null; status: string; uploadExpiresAt?: Date | null; uploadSize?: number | null;
  source: { key: string }; manualMovieId?: number | null; manualDuration?: number | null;
  presentation?: { title?: string | null; description?: string | null } | null }, media = storage) {
  if (job.status === 'completed') return shortUploadStatus(job._id);
  if (job.status === 'failed' || !job.uploadExpiresAt || job.uploadExpiresAt.getTime() <= Date.now()) throw fail('Yuklash vaqti tugagan. Videoni qayta tanlang.');
  const token = randomBytes(16).toString('hex');
  const claim = await ShortsJob.updateOne({ _id: job._id, manualDirect: true, $or: [{ status: 'uploading' }, { status: 'processing', leaseUntil: { $lte: new Date() } }] },
    { $set: { status: 'processing', token, leaseUntil: new Date(Date.now() + 60000) } });
  if (!claim.matchedCount) return shortUploadStatus(job._id);
  try {
    // Confirm the PUT arrived; no download, decode, fingerprint or duplicate lookup.
    const object = await media.head(job.source.key);
    if (object.ContentLength !== job.uploadSize) throw fail('Video to‘liq yuklanmagan. Qayta yuklang.');
    const movie = await Movie.findOne({ id: job.manualMovieId }).select('homeImgPoster').lean();
    if (!movie) throw fail('Biriktiriladigan kino topilmadi.');
    const raw = movie.homeImgPoster ?? '';
    const poster = /^https?:\/\//i.test(raw) ? raw : raw ? `${env.publicUrl}/api/media/movieimg/${encodeURIComponent(raw.split('/').at(-1) ?? '')}` : '';
    const shortId = job.shortId ?? job._id.slice(0, 24);
    await Short.updateOne({ _id: shortId }, { $setOnInsert: { _id: shortId, fileHash: job._id, manual: true, manualPoster: poster,
      movieId: job.manualMovieId, title: job.presentation!.title, description: job.presentation?.description ?? '',
      videoKey: job.source.key, thumbnailKey: '', duration: job.manualDuration ?? 0, fingerprintVersion: 0, frames: [], status: 'ready' } }, { upsert: true });
    await ShortsJob.updateOne({ _id: job._id, token }, { $set: { status: 'completed', shortId, uploadCleaned: true, leaseUntil: new Date(0) } });
    return shortUploadStatus(job._id);
  } catch (error) {
    await ShortsJob.updateOne({ _id: job._id, token, status: 'processing' }, { $set: { status: 'uploading', leaseUntil: new Date(0) } });
    throw error;
  }
}

export async function shortUploadStatus(rawId: unknown) {
  const id = parseAdminShort(uploadIdSchema, rawId);
  const job = await ShortsJob.findOne({ _id: id, manual: true }).select('status shortId').lean();
  if (!job) throw fail('Yuklash topilmadi.', 404);
  return { id, status: job.status, shortId: job.shortId ?? null };
}

let cleaning = false;
/** Staging files are independent of chat media and are never public Shorts assets. */
export async function cleanShortUploads(media = storage) {
  if (cleaning) return;
  cleaning = true;
  try {
    await ShortsJob.updateMany({ manual: true, $or: [{ status: 'uploading' }, { manualDirect: true, status: 'processing', leaseUntil: { $lte: new Date() } }], uploadExpiresAt: { $lte: new Date() } }, { $set: { status: 'failed', error: 'UPLOAD_EXPIRED' } });
    const jobs = await ShortsJob.find({ manual: true, uploadCleaned: false, status: { $in: ['completed', 'duplicate', 'failed'] },
      // A signed PUT can be reused until it expires. Wait before deleting staging.
      uploadExpiresAt: { $lte: new Date() }, uploadCleanupNextAt: { $lte: new Date() } }).sort({ uploadCleanupNextAt: 1, uploadExpiresAt: 1 }).limit(5).lean();
    for (const job of jobs) {
      const valid = job.manualDirect ? new RegExp(`^shorts/${job._id}/video\\.(mp4|webm|mov)$`) : new RegExp(`^shorts-upload/${job._id}/source\\.(mp4|webm|mov)$`);
      if (job.source?.kind !== 'r2' || !valid.test(job.source.key)) continue;
      try {
        if (job.manualDirect && await Short.exists({ videoKey: job.source.key })) {
          await ShortsJob.updateOne({ _id: job._id }, { $set: { uploadCleaned: true } });
          continue;
        }
        await media.remove(job.source.key);
        await ShortsJob.updateOne({ _id: job._id }, { $set: { uploadCleaned: true } });
      } catch {
        const attempts = (job.uploadCleanupAttempts ?? 0) + 1;
        await ShortsJob.updateOne({ _id: job._id }, { $set: { uploadCleanupAttempts: attempts, uploadCleanupNextAt: new Date(Date.now() + Math.min(3600000, 30000 * 2 ** Math.min(attempts, 7))) } });
        console.warn('[SHORTS]', { event: 'manual-upload-cleanup-pending', jobId: job._id });
      }
    }
  } finally { cleaning = false; }
}
let timer: ReturnType<typeof setInterval> | undefined;
export function startShortUploadCleanup() {
  if (timer) return;
  timer = setInterval(() => { void cleanShortUploads().catch(() => console.warn('[SHORTS]', { event: 'manual-cleanup-unavailable' })); }, 30000);
  timer.unref();
}
