import { signShort } from '../shorts-storage.js';
import { cleanupShortsAssets } from '../shorts-asset-cleanup.js';
import { adminShortsQuery, editShortSchema, parseAdminShort, shortIdSchema } from './shorts-admin.validation.js';
import { shortsAdminRepository, type AdminShortRow, type MovieRef } from './shorts-admin.repository.js';
const defaults = {
  ...shortsAdminRepository,
  sign: signShort,
  wake: (id: string) => { void cleanupShortsAssets(id).catch(() => { console.warn('[SHORTS]', { event: 'asset-cleanup-deferred' }); }); },
};
export function createShortsAdminService(deps = defaults) {
  async function present(row: AdminShortRow, movie: MovieRef | null) {
    return { id: row._id, movieId: row.movieId, title: row.title, description: row.description, duration: row.duration, movie,
      videoUrl: await deps.sign(row.videoKey), thumbnailUrl: row.thumbnailKey ? await deps.sign(row.thumbnailKey) : row.manualPoster ?? '' };
  }
  return {
    async page(raw: unknown) {
      const query = parseAdminShort(adminShortsQuery, raw), rows = await deps.list(query);
      const visible = rows.slice(0, query.limit), films = await deps.movies([...new Set(visible.map(row => row.movieId))]);
      const items = await Promise.all(visible.map(row => present(row, films.find(film => film.id === row.movieId) ?? null)));
      return { items, hasMore: rows.length > query.limit, nextCursor: rows.length > query.limit ? items.at(-1)!.id : null };
    },
    async update(rawId: unknown, raw: unknown) {
      const id = parseAdminShort(shortIdSchema, rawId), data = parseAdminShort(editShortSchema, raw);
      const movie = await deps.movie(data.movieId);
      if (!movie) throw Object.assign(new Error('Biriktiriladigan kino bazada topilmadi'), { status: 400 });
      const row = await deps.update(id, data);
      if (!row) throw Object.assign(new Error('Shorts topilmadi'), { status: 404 });
      return present(row, movie);
    },
    async remove(rawId: unknown) {
      const id = parseAdminShort(shortIdSchema, rawId);
      if (!await deps.remove(id)) throw Object.assign(new Error('Shorts topilmadi'), { status: 404 });
      try { deps.wake(id); } catch { console.warn('[SHORTS]', { event: 'asset-cleanup-deferred' }); }
      return { id, cleanupPending: true };
    },
  };
}
export const shortsAdminService = createShortsAdminService();
