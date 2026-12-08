import {serperStage} from '../utils/serper-usage.js';
import {noteAIUsageMovie} from '../utils/ai-usage.js';
import {moviePosterQuery} from '../utils/movie-poster-query.js';
import {searchImages} from './serper.service.js';
import {findUzbekMovieLinks,uzbekReleaseTitle} from './uzbek-movie.service.js';
import {selectWorkingPosters} from './movie-poster-probe.js';
import {emptyDossier} from './movie-dossier.js';
import type {MovieSearchResult} from '../types/movie-search.types.js';
import {isPublicHttpsUrl} from '../catalog/validators/catalog.validator.js';
import type {ChatProgress} from '../types/chat-progress.types.js';
import {optionalBeforeDeadline} from '../utils/optional-before-deadline.js';

export function renderBriefMovie(movie:MovieSearchResult){
 const language=movie.language??'uz';const labels={uz:{about:'Kino haqida',confirm:'Siz izlagan kino shumi?'},ru:{about:'О фильме',confirm:'Это фильм, который вы искали?'},en:{about:'About the film',confirm:'Is this the film you were looking for?'}}[language];
 const synopsis=movie.details?.synopsis.value?.trim();
 return [`### ${labels.about}`,synopsis?synopsis.slice(0,600):`${movie.title}${movie.year?` (${movie.year})`:''}`,labels.confirm].join('\n\n');
}
export async function briefMovieResponse(input:MovieSearchResult,signal:AbortSignal,deps={searchImages,findLinks:findUzbekMovieLinks,select:selectWorkingPosters},onProgress?:ChatProgress){
 noteAIUsageMovie(input);
 const meteredsearchImages=(...args:Parameters<typeof searchImages>)=>serperStage('posters',()=>deps.searchImages(...args));
 const movie=structuredClone(input);movie.presentation='brief';movie.trailer=null;movie.catalogPortraits=[];
 let linksReady=!!movie.uzbekLinks?.length;
 if(!linksReady)onProgress?.('uzbek_links');
 // Finish the user-facing link search before returning the answer. Background
 // catalog enrichment is separate and must not be the first useful link lookup.
 const linksTask=optionalBeforeDeadline((async()=>{
  if(linksReady)return movie.uzbekLinks!;
  for(let attempt=0;attempt<2&&!signal.aborted;attempt++){
   try {
    const links=await deps.findLinks(movie);
    if(links.length)return links;
   }catch{ /* A second bounded lookup can recover a temporary provider failure. */ }
  }
  return [];
 })(),signal,movie.uzbekLinks??[]).finally(()=>{linksReady=true;});
 if(!movie.posters.length){
  onProgress?.('posters');
  try{
   for(let attempt=0;attempt<2&&!movie.posters.length&&!signal.aborted;attempt++){
    const result=await optionalBeforeDeadline(meteredsearchImages(moviePosterQuery(movie.title,movie.year,movie.titleRu,attempt),{num:10}),signal,{images:[]});
    const candidates=(result.images??[]).filter(image=>{const years=image.title?.match(/\b(?:19|20)\d{2}\b/g)??[];return isPublicHttpsUrl(image.imageUrl)&&(!movie.year||!years.length||years.some(year=>Number(year)===movie.year))&&(!image.imageWidth||image.imageWidth>=250)&&(!image.imageHeight||image.imageHeight>=350);}).map(image=>({url:image.imageUrl,sourceUrl:image.link&&isPublicHttpsUrl(image.link)?image.link:null}));
    movie.posters=await deps.select(candidates,signal);
   }
  }catch{ /* Identification survives optional poster service failure. */ }
 }
 if(!linksReady)onProgress?.('uzbek_links');
 movie.uzbekLinks=await linksTask;movie.titleUz=uzbekReleaseTitle(movie.uzbekLinks)??movie.titleUz;
 movie.details??=emptyDossier();
 return {text:renderBriefMovie(movie),movie};
}
