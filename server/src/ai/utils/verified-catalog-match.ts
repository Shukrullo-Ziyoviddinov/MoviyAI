import {catalogNameKeys,identityIdEvidence} from '../catalog/utils/catalog-identity.js';
import type {MovieSearchResult} from '../types/movie-search.types.js';

/** A missing year is not a mismatch. Require the same film page instead. */
export function verifiedCatalogMatch(result:MovieSearchResult,candidate:MovieSearchResult):boolean{
 const names=catalogNameKeys([result.title,result.titleUz,result.titleRu]);
 if(!candidate.catalogId||!catalogNameKeys([candidate.title,candidate.titleUz,candidate.titleRu]).some(name=>names.includes(name)))return false;
 if(result.year!=null&&candidate.year!=null&&result.year!==candidate.year)return false;
 const sources=(movie:MovieSearchResult)=>[...(movie.identitySources??movie.sources),...(movie.uzbekLinks??[])];
 const left=identityIdEvidence(sources(result),'movie'),right=identityIdEvidence(sources(candidate),'movie');
 if(left.conflicts.length||right.conflicts.length)return false;
 for(const key of ['imdbId','kinopoiskId'] as const){
  if(left.ids[key]&&right.ids[key]&&left.ids[key]!==right.ids[key])return false;
 }
 if(result.year!=null&&candidate.year===result.year)return true;
 const page=(value:string)=>{try{const url=new URL(value);return url.protocol==='https:'&&url.pathname!=='/'?url.origin+url.pathname.replace(/\/$/,''):null;}catch{return null;}};
 const pages=new Set(sources(candidate).map(source=>page(source.url)).filter(Boolean));
 return sources(result).some(source=>{const key=page(source.url);return key!==null&&pages.has(key);});
}
