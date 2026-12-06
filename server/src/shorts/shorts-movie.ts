import { Movie } from '../models/Movie.js';
import {findCatalogChatCandidates} from '../ai/services/catalog-chat-lookup.service.js';
import {verifiedCatalogMatch} from '../ai/utils/verified-catalog-match.js';
import { catalogNameKeys, identityIds } from '../ai/catalog/utils/catalog-identity.js';
import { catalogMatcher, movieMatchInput } from '../ai/catalog/services/catalog-match.service.js';
import { prepareCatalogDraft } from '../ai/catalog/mappers/movie.mapper.js';
import type { MovieSearchResult } from '../ai/types/movie-search.types.js';
type Candidate = { id: number; title?: { uz?: string | null; ru?: string | null }; specs?: { year?: number | null } | null; catalogIdentity?: { originalTitle?: string | null; imdbId?: string | null; kinopoiskId?: string | null } | null };
const defaults = {
  get: (id: number) => Movie.findOne({ id }).select('id title specs.year catalogIdentity').lean() as Promise<Candidate | null>,
  match: (movie: MovieSearchResult) => catalogMatcher.movie(movieMatchInput(prepareCatalogDraft(movie, { language: movie.language ?? 'uz' }))),
  candidates: (movie:MovieSearchResult)=>findCatalogChatCandidates([movie.title,movie.titleUz??'',movie.titleRu??''],movie.year,movie.language??'uz'),
};
/** A remembered numeric ID is a hint, not permission to attach an unrelated film. */
export async function resolveShortMovie(movie: MovieSearchResult, deps:Omit<typeof defaults,'candidates'>&Partial<Pick<typeof defaults,'candidates'>> = defaults): Promise<number | null> {
  if (movie.catalogId) {
    const row = await deps.get(movie.catalogId);
    const names = catalogNameKeys([movie.title, movie.titleUz, movie.titleRu]);
    const ids = identityIds(movie.identitySources ?? movie.sources, 'movie');
    const conflict = row && (ids.imdbId && row.catalogIdentity?.imdbId && ids.imdbId !== row.catalogIdentity.imdbId
      || ids.kinopoiskId && row.catalogIdentity?.kinopoiskId && ids.kinopoiskId !== row.catalogIdentity.kinopoiskId);
    if (row && !conflict && (movie.year == null || row.specs?.year == null || movie.year === row.specs.year)
      && catalogNameKeys([row.title?.uz, row.title?.ru, row.catalogIdentity?.originalTitle]).some(name => names.includes(name))) return row.id;
  }
  const match = await deps.match(movie);
  if(match.status==='existing')return match.id;
  if(match.status!=='conflict'&&deps.candidates){
    const candidates=await deps.candidates(movie);
    if(candidates.length===1&&verifiedCatalogMatch(movie,candidates[0]))return candidates[0].catalogId!;
  }
  return null;
}
