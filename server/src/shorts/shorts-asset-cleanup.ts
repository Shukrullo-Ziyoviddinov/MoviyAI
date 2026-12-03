import { Short } from './shorts.model.js';
import { removeShort } from './shorts-storage.js';
type DeletedShort = { _id: string; fileHash: string; assetHash?:string|null; videoKey: string; thumbnailKey: string; manual?: boolean; cleanupAttempts?: number };
const defaults = {
  rows: (id?: string) => Short.find({ status: 'deleted', cleanupPending: true, ...(id ? { _id: id } : { cleanupNextAt: { $lte: new Date() } }) }).sort({ cleanupNextAt: 1 }).limit(5).lean() as Promise<DeletedShort[]>,
  remove: (key: string) => removeShort(key, AbortSignal.timeout(20000)),
  async complete(id: string) { await Short.updateOne({ _id: id, status: 'deleted' }, { $set: { cleanupPending: false, cleanupAttempts: 0 } }); },
  async retry(id: string, attempts: number, when: Date) { await Short.updateOne({ _id: id, status: 'deleted' }, { $set: { cleanupAttempts: attempts, cleanupNextAt: when } }); },
  now: () => new Date(),
};
export function createShortsAssetCleanup(deps = defaults) {
  return async (id?: string) => {
    for (const row of await deps.rows(id)) {
      try {
        const assetHash=row.assetHash??row.fileHash;
        if (!/^[a-f0-9]{64}$/.test(assetHash) || !new RegExp(`^shorts/${assetHash}/video\\.${row.manual ? '(mp4|webm|mov)' : '(mp4|webm)'}$`).test(row.videoKey)
          || !(row.thumbnailKey === `shorts/${assetHash}/poster.jpg` || row.manual && !row.thumbnailKey)) throw Error('SHORTS_ASSET_KEY');
        await deps.remove(row.videoKey); if (row.thumbnailKey) await deps.remove(row.thumbnailKey);
        await deps.complete(row._id);
      } catch {
        const attempts = (row.cleanupAttempts ?? 0) + 1;
        await deps.retry(row._id, attempts, new Date(+deps.now() + Math.min(3600000, 30000 * 2 ** Math.min(attempts - 1, 7))));
        console.warn('[SHORTS]', { event: 'asset-cleanup-pending', shortId: row._id, attempts });
      }
    }
  };
}
export const cleanupShortsAssets = createShortsAssetCleanup();
let timer: ReturnType<typeof setInterval> | undefined, running = false;
export function startShortsAssetCleanup() {
  if (timer) return;
  const run = async () => { if (running) return; running = true;
    try { await cleanupShortsAssets(); } catch { console.warn('[SHORTS]', { event: 'asset-cleanup-scan-deferred' }); }
    finally { running = false; }
  };
  timer = setInterval(() => { void run(); }, 15000); timer.unref(); void run();
}
