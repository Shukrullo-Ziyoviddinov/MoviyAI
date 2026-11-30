import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getR2Client } from '../services/r2.service.js';
import { env } from '../config/env.js';
import { ShortsSourceDeletion } from './shorts.model.js';
import { shortsSourceRetention, validRetainedSourceKey } from './shorts-source-retention.js';
type Deletion = { _id: string; attempts?: number };
const defaults = {
  rows: (key?: string) => ShortsSourceDeletion.find(key ? { _id: key } : { nextAttemptAt: { $lte: new Date() } }).sort({ nextAttemptAt: 1, createdAt: 1 }).limit(5).lean() as Promise<Deletion[]>,
  held: shortsSourceRetention.held,
  async remove(key: string) {
    if (!validRetainedSourceKey(key)) throw Error('SHORTS_SOURCE_DELETE_KEY');
    await getR2Client().send(new DeleteObjectCommand({ Bucket: env.r2Bucket, Key: key }), { abortSignal: AbortSignal.timeout(20000) });
  },
  async complete(key: string) { await ShortsSourceDeletion.deleteOne({ _id: key }); },
  async retry(key: string, attempts: number, when: Date) { await ShortsSourceDeletion.updateOne({ _id: key }, { $set: { attempts, nextAttemptAt: when } }); },
  now: () => new Date(),
};
export function createShortsSourceDeletion(deps = defaults) {
  return async function drain(key?: string) {
    for (const row of await deps.rows(key)) {
      try {
        if (!validRetainedSourceKey(row._id)) throw Error('SHORTS_SOURCE_DELETE_KEY');
        if (await deps.held(row._id)) { await deps.retry(row._id, row.attempts ?? 0, new Date(+deps.now() + 30000)); continue; }
        await deps.remove(row._id);
        await deps.complete(row._id);
      } catch {
        const attempts = (row.attempts ?? 0) + 1;
        await deps.retry(row._id, attempts, new Date(+deps.now() + Math.min(3600000, 30000 * 2 ** Math.min(attempts - 1, 7))));
        console.warn('[SHORTS]', { event: 'source-deletion-retry', attempts });
      }
    }
  };
}
export const drainShortsSourceDeletions = createShortsSourceDeletion();

let timer: ReturnType<typeof setInterval> | undefined, running = false;
/** Cleanup must not wait behind long FFmpeg work or its distributed writer lease. */
export function startShortsSourceDeletionWorker() {
  if (timer) return;
  const run = async () => {
    if (running) return;
    running = true;
    try { await drainShortsSourceDeletions(); }
    catch { console.warn('[SHORTS]', { event: 'source-deletion-scan-deferred' }); }
    finally { running = false; }
  };
  timer = setInterval(() => { void run(); }, 10000); timer.unref(); void run();
}
