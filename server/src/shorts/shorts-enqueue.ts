import { createHash } from 'node:crypto';
import { ShortsJob } from './shorts.model.js';
import { shortsSource } from './shorts-source.js';
import type { ChatImageUrl, MovieSearchResult } from '../ai/types/movie-search.types.js';
import {currentShortsCorrection} from '../ai/utils/chat-operation.js';
export async function enqueueShort(video: ChatImageUrl, movie: MovieSearchResult) {
  if (movie.confidence === 'low' || !movie.title.trim()) return;
  const source = shortsSource(video);
  const correction=currentShortsCorrection();
  if(correction){
    await ShortsJob.updateOne({_id:correction.jobId,correctionRevision:correction.revision,correctionState:'analyzing'},
      {$set:{correctionMovie:movie,correctionSource:source}}).maxTimeMS(2000);
    return; // The conversation commits verification; never create a second Short.
  }
  const id = createHash('sha256').update(JSON.stringify(source)).digest('hex');
  try { await ShortsJob.updateOne({ _id: id }, { $setOnInsert: { source, movie, status: 'pending' } }, { upsert: true }).maxTimeMS(2000); }
  catch (error) { if ((error as { code?: number }).code !== 11000) throw error; }
}
