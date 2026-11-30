import { Router } from 'express';
import { z } from 'zod';
import { Short } from './shorts.model.js';
import { signShort } from './shorts-storage.js';
import { asyncHandler } from '../utils/asyncHandler.js';
const router = Router();
const hash = z.string().regex(/^[a-f0-9]{24}$/);
const querySchema = z.object({ cursor: hash.optional(), around: hash.optional(), direction: z.enum(['next', 'previous']).default('next'), limit: z.coerce.number().int().min(1).max(24).default(12) }).strict().refine(value => !value.around || !value.cursor);
async function present(row: { _id: string; movieId: number; title: string; description: string; duration: number; videoKey: string; thumbnailKey: string; manualPoster?: string }) {
  return { id: row._id, movieId: row.movieId, title: row.title, description: row.description, duration: row.duration,
    videoUrl: await signShort(row.videoKey), thumbnailUrl: row.thumbnailKey ? await signShort(row.thumbnailKey) : row.manualPoster ?? '' };
}
router.get('/', asyncHandler(async (req, res) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ ok: false, error: 'Invalid Shorts query' }); return; }
  const { cursor, limit, around, direction } = parsed.data;
  const fields = '_id movieId title description duration videoKey thumbnailKey manualPoster';
  const read = (filter: Record<string, unknown>, sort: 1 | -1, count: number) => Short.find({ status: 'ready', ...filter }).select(fields).sort({ _id: sort }).limit(count).maxTimeMS(5000).lean();
  let rows, hasMore: boolean, hasPrevious: boolean;
  if (around) {
    const [before, active, after] = await Promise.all([read({ _id: { $gt: around } }, 1, 7), read({ _id: around }, -1, 1), read({ _id: { $lt: around } }, -1, 7)]);
    if (!active.length) { res.sendStatus(404); return; }
    rows = [...before.slice(0, 6).reverse(), ...active, ...after.slice(0, 6)]; hasMore = after.length > 6; hasPrevious = before.length > 6;
  } else {
    const previous = direction === 'previous';
    const found = await read(cursor ? { _id: { [previous ? '$gt' : '$lt']: cursor } } : {}, previous ? 1 : -1, limit + 1);
    rows = found.slice(0, limit); if (previous) rows.reverse();
    hasMore = previous ? !!cursor : found.length > limit; hasPrevious = previous ? found.length > limit : !!cursor;
  }
  const items = await Promise.all(rows.map(present));
  res.set('Cache-Control', 'no-store').json({ ok: true, data: { items, hasMore, hasPrevious, nextCursor: hasMore ? items.at(-1)?.id ?? null : null, previousCursor: hasPrevious ? items[0]?.id ?? null : null } });
}));
router.get('/:id', asyncHandler(async (req, res) => {
  const parsed = hash.safeParse(req.params.id);
  if (!parsed.success) { res.sendStatus(400); return; }
  const row = await Short.findOne({ _id: parsed.data, status: 'ready' }).select('_id movieId title description duration videoKey thumbnailKey manualPoster').lean();
  if (!row) { res.sendStatus(404); return; }
  res.set('Cache-Control', 'no-store').json({ ok: true, data: await present(row) });
}));
export default router;
