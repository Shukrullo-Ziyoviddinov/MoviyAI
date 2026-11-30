import { Movie } from '../models/Movie.js';
import { signShort } from './shorts-storage.js';
type ShortRow = { _id: string; movieId: number; title: string; description: string; duration: number; videoKey: string; thumbnailKey: string; manualPoster?: string; likeCount?: number };
const defaults = {
  movies: (ids: number[]) => Movie.find({ id: { $in: ids } }).select('id title catalogIdentity.originalTitle homeImgPoster genre ratingImdb ratingKinopoisk').maxTimeMS(5000).lean(),
  sign: signShort,
};
/** One bounded movie query for the whole feed page; no full detail payloads. */
export async function presentShorts(rows: ShortRow[], deps = defaults) {
  if (!rows.length) return [];
  const films = await deps.movies([...new Set(rows.map(row => row.movieId))]);
  const byId = new Map(films.map(movie => [movie.id, movie]));
  return Promise.all(rows.map(async row => ({
    id: row._id, movieId: row.movieId, title: row.title, description: row.description, duration: row.duration, likeCount: row.likeCount ?? 0,
    videoUrl: await deps.sign(row.videoKey), thumbnailUrl: row.thumbnailKey ? await deps.sign(row.thumbnailKey) : row.manualPoster ?? '',
    movie: byId.get(row.movieId) ?? null,
  })));
}
