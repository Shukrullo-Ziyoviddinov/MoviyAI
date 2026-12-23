import {namedVideoSearchHint} from './video-recognition-policy.js';
type Clues={query:string;titles?:string[];year?:number|null;searchAnchors?:string[];
 moments?:Array<{seconds:number;observation:string;dialogue:string|null}>;actorHypotheses?:Array<{name:string;confidence:string}>};
type Source={title:string;snippet:string};
/** Spend the existing second-search slot on plot evidence before an expensive
 * visual verdict when a grounded title query returned only thin catalogue info.
 * This plans retrieval only; the independent visual/evidence gates stay intact. */
export function videoEvidenceQuery(clues:Clues,sources:Source[]):string|undefined{
 if(!namedVideoSearchHint(clues)||!sources.length||sources.length>2)return;
 const normalize=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const aliases=(clues.titles??[]).filter(title=>title.trim().length>=4);
 const title=aliases.find(title=>sources.every(source=>(' '+normalize(source.title+' '+source.snippet)+' ').includes(' '+normalize(title)+' ')));
 if(!title)return;
 if(clues.year&&sources.some(source=>{const years:string[]=source.title.match(/\b(?:19|20)\d{2}\b/g)??[];return years.length&&!years.includes(String(clues.year));}))return;
 let observed=[...(clues.searchAnchors??[]),...(clues.moments??[]).map(moment=>moment.observation)].join(' ');
 for(const name of [...aliases,...(clues.actorHypotheses??[]).map(actor=>actor.name)])observed=normalize(observed).replaceAll(normalize(name),' ');
 const stop=new Set(['movie','film','scene','their','there','where','wearing','holds','holding','looks','looking','toward','behind','front','white','black','woman','young','with','from','that','this','them','they','clad']);
 const words=new Set((normalize(observed).match(/\p{L}{4,}/gu)??[]).filter(word=>!stop.has(word)));
 if(!words.size)return;
 // Rich plot/scene results already deserve direct visual verification. Do not
 // consume another search merely because a candidate name is familiar.
 if(sources.some(source=>{
  const text=normalize(source.snippet);if(text.split(' ').length>45)return true;
  return [...words].filter(word=>new RegExp(`(?:^| )${word}s?(?: |$)`,'u').test(text)).length>=2;
 }))return;
 return [title.replace(/["\r\n]/g,' '),clues.year??'','synopsis'].filter(Boolean).join(' ').slice(0,350);
}
