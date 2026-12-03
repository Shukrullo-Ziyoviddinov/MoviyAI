import { Short } from '../shorts.model.js';
import { Movie } from '../../models/Movie.js';
import { adminShortsQuery, editShortSchema } from './shorts-admin.validation.js';
export type AdminShortRow = { _id: string; movieId: number; title: string; description: string; videoKey: string; thumbnailKey: string; manualPoster?: string; duration: number };
export type MovieRef = { id: number; title?: { uz?: string | null; ru?: string | null }; homeImgPoster?: string | null; specs?: { year?: number | null } | null; catalogIdentity?: { originalTitle?: string } | null };
const cardFields = '_id movieId title description videoKey thumbnailKey manualPoster duration';
const movieFields = 'id title homeImgPoster specs.year catalogIdentity.originalTitle';
export const shortsAdminRepository = {
  async list(query: ReturnType<typeof adminShortsQuery.parse>) {
    const literal = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return Short.find({ status: 'ready', ...(query.cursor ? { _id: { $lt: query.cursor } } : {}), ...(literal ? { $or: [{ title: { $regex: literal, $options: 'i' } }, { description: { $regex: literal, $options: 'i' } }, ...(/^\d+$/.test(query.q) ? [{ movieId: Number(query.q) }] : [])] } : {}) })
      .select(cardFields).sort({ _id: -1 }).limit(query.limit + 1).maxTimeMS(5000).lean() as Promise<AdminShortRow[]>;
  },
  movies: (ids: number[]) => Movie.find({ id: { $in: ids } }).select(movieFields).lean() as Promise<MovieRef[]>,
  movie: (id: number) => Movie.findOne({ id }).select(movieFields).lean() as Promise<MovieRef | null>,
  update: (id: string, data: ReturnType<typeof editShortSchema.parse>) => Short.findOneAndUpdate({ _id: id, status: 'ready' }, { $set: data }, { returnDocument: 'after', runValidators: true }).select(cardFields).lean() as Promise<AdminShortRow | null>,
  async remove(id: string) {
    const row = await Short.findOneAndUpdate({ _id: id, status: { $in: ['ready', 'deleted'] } }, { $set: { status: 'deleted', recognitionRejected:false, deletedAt: new Date(), cleanupPending: true, cleanupNextAt: new Date(0) } }, { returnDocument: 'after' }).select('_id').lean();
    return !!row;
  },
};
