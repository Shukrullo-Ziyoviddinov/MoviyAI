import { VideoImportJobModel } from '../ai/video-import/models/video-import.model.js';
import { VideoRecognitionModel } from '../ai/video-import/models/video-recognition.model.js';
import { videoImportStorage } from '../ai/video-import/services/video-import-storage.service.js';
import { Short } from './shorts.model.js';
import type { ShortsSource } from './shorts-source.js';
type Import = { _id: string; ownerKind: string; status: string; r2Key?: string | null; reservedKeys?: string[]; deletedAt?: Date | null; purgedAt?: Date | null; leaseToken?: string; leaseUntil?: Date; shortsMediaReleasedAt?: Date | null };
type Recognition = { status: string; result?: unknown; deletedAt?: Date | null; leaseToken?: string; leaseUntil?: Date };
const defaults = {
  published: (id: string) => Short.exists({ _id: id, status: { $in: ['ready', 'deleted'] } }).then(Boolean),
  getImport: (id: string) => VideoImportJobModel.findById(id).lean() as Promise<Import | null>,
  getRecognition: (id: string) => VideoRecognitionModel.findById(id).select('status result deletedAt leaseToken leaseUntil').lean() as Promise<Recognition | null>,
  remove: (key: string, signal: AbortSignal) => videoImportStorage.remove(key, signal),
  markReleased: async (id: string, now: Date) => { await VideoImportJobModel.updateOne({ _id: id, ownerKind: 'telegram', status: 'completed', deletedAt: null }, { $set: { shortsMediaReleasedAt: now } }); },
  now: () => new Date(),
};
/** Telegram URL imports are preparation files, not Telegram attachments.
 * Dispose only the temporary owned import copy, after independent publication.
 * Keep identity metadata and the cached recognition result for retries/opening.
 */
export async function releaseShortsSource(source: ShortsSource, shortId: string, signal: AbortSignal, deps = defaults): Promise<boolean> {
  if (source.kind !== 'r2') return true;
  const match = source.key.match(/^videoimport\/([a-f0-9]{64})\/[a-f0-9]{64}\.(?:mp4|webm)$/);
  if (!match) return true; // User-uploaded chat files keep their original lifetime.
  const row = await deps.getImport(match[1]);
  if (!row || row.ownerKind !== 'telegram' || row.deletedAt || row.purgedAt || row.shortsMediaReleasedAt) return true;
  const now = deps.now();
  if (row.status !== 'completed' || row.r2Key !== source.key || row.leaseToken && row.leaseUntil && row.leaseUntil > now) return false;
  if (!await deps.published(shortId)) return false;
  const result = await deps.getRecognition(row._id);
  if (!result || result.status !== 'completed' || !result.result || result.deletedAt || result.leaseToken && result.leaseUntil && result.leaseUntil > now) return false;
  const keys = [...new Set([row.r2Key, ...(row.reservedKeys ?? [])].filter((key): key is string => !!key))];
  if (keys.some(key => !new RegExp(`^videoimport/${row._id}/[a-f0-9]{64}\\.(mp4|webm)$`).test(key))) throw Error('SHORTS_IMPORT_CLEANUP_KEY');
  for (const key of keys) { signal.throwIfAborted(); await deps.remove(key, signal); }
  await deps.markReleased(row._id, now);
  return true;
}
