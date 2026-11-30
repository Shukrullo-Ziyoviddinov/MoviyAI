import { createHash } from 'node:crypto';
import { ShortsJob } from './shorts.model.js';
import { shortsSource } from './shorts-source.js';
import type { ChatImageUrl, MovieSearchResult } from '../ai/types/movie-search.types.js';
export async function enqueueShort(video: ChatImageUrl, movie: MovieSearchResult) {
  if (movie.confidence === 'low' || !movie.title.trim()) return;
  const source = shortsSource(video);
  const id = createHash('sha256').update(JSON.stringify(source)).digest('hex');
  try { await ShortsJob.updateOne({ _id: id }, { $setOnInsert: { source, movie, status: 'pending' } }, { upsert: true }).maxTimeMS(2000); }
  catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
}
