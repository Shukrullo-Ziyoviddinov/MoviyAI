import { ShortsJob, ShortsSourceDeletion } from './shorts.model.js';
import { findPublishedReservation, type ReservedShort } from './shorts-publication.js';
export type RetainedJob = ReservedShort & { _id: string; status: 'pending' | 'retry' | 'processing'; createdAt?: Date; sourceRetainUntil?: Date | null; leaseUntil?: Date | null };
export const validRetainedSourceKey = (key: string) => /^(?:chatvideo\/[a-zA-Z0-9-]+\/[a-zA-Z0-9-]+\/0-[a-f0-9]{64}|videoimport\/[a-f0-9]{64}\/[a-f0-9]{64}\.(?:mp4|webm))$/.test(key);
const defaults = {
  jobs: (key: string) => ShortsJob.find({ 'source.kind': 'r2', 'source.key': key, status: { $in: ['pending', 'retry', 'processing'] } }).select('_id status createdAt sourceRetainUntil leaseUntil reservedVideoKey reservedThumbnailKey').lean() as Promise<RetainedJob[]>,
  published: async (row: RetainedJob) => Boolean(await findPublishedReservation(row)),
  async expire(row: RetainedJob, now: Date) {
    const result = await ShortsJob.updateOne({ _id: row._id, status: row.status, ...(row.status === 'processing' ? { leaseUntil: { $lte: now } } : {}) },
      { $set: { status: 'failed', error: 'SOURCE_RETENTION_EXPIRED', leaseUntil: new Date(0) } });
    return result.modifiedCount > 0;
  },
  async defer(key: string) {
    try { await ShortsSourceDeletion.updateOne({ _id: key }, { $setOnInsert: { attempts: 0, nextAttemptAt: new Date(0) } }, { upsert: true }); }
    catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
  },
  now: () => new Date(),
};
/** Source retention is durable and bounded; completed/duplicate/failed jobs hold nothing. */
export function createShortsSourceRetention(deps: Omit<typeof defaults, 'published'> & Partial<Pick<typeof defaults, 'published'>> = defaults) {
  async function held(key: string): Promise<boolean> {
    if (!validRetainedSourceKey(key)) return false;
    const now = deps.now();
    for (const row of await deps.jobs(key)) {
      if (await deps.published?.(row)) continue;
      const until = row.sourceRetainUntil ?? new Date(row.createdAt ? row.createdAt.getTime() + 86400000 : 0);
      if (until > now || row.status === 'processing' && row.leaseUntil && row.leaseUntil > now) return true;
      // Reclaimed/renewed work wins over a stale expiry observation.
      if (!await deps.expire(row, now)) return true;
    }
    return false;
  }
  return { held, async deferDeletion(key: string) {
    if (!await held(key)) return false;
    // Transfer ownership of deletion before callers discard their chat references.
    await deps.defer(key);
    // If Shorts finished while we queued the deletion, allow immediate cleanup.
    return held(key);
  } };
}
export const shortsSourceRetention = createShortsSourceRetention();
export const deferShortsSourceDeletion = shortsSourceRetention.deferDeletion;
