import {adminAIUsageRepository,usageMovieKey} from './admin-ai-usage.repository.js';

const count=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:0;
const date=(v:unknown)=>v instanceof Date&&Number.isFinite(v.getTime())?v.toISOString():null;
export function usageTotals(row:Record<string,unknown>={}){
 return {calls:count(row.calls),inputTokens:count(row.inputTokens),outputTokens:count(row.outputTokens),
  totalTokens:count(row.inputTokens)+count(row.outputTokens),cachedTokens:count(row.cachedTokens),
  reasoningTokens:count(row.reasoningTokens),audioSeconds:count(row.audioSeconds),estimatedUsd:count(row.estimatedUsd),
  unreportedCalls:count(row.unreportedCalls),firstAt:date(row.firstAt),lastAt:date(row.lastAt)};
}
export function createAdminAIUsageService(deps=adminAIUsageRepository){
 return async(idValue?:unknown)=>{
  let movie:{id:number;title:string}|undefined,keys:string[]|undefined;
  if(idValue!==undefined){
   if(typeof idValue!=='string'||!/^[1-9]\d{0,14}$/.test(idValue)||!Number.isSafeInteger(Number(idValue)))throw Object.assign(Error('Kino ID noto‘g‘ri.'),{status:400});
   const row=await deps.movie(Number(idValue));
   if(!row)throw Object.assign(Error('Kino topilmadi.'),{status:404});
   movie={id:row.id,title:row.title?.uz??row.title?.ru??String(row.id)};
   const original=row.catalogIdentity?.originalTitle,research=row.catalogResearch?.result;
   // Prefer original identity; localized card names need not be the AI title.
   const titles=[original,research?.title,...(!original&&!research?.title?[row.title?.uz,row.title?.ru]:[])].filter((v):v is string=>typeof v==='string'&&!!v.trim());
   keys=[...new Set([...titles.map(title=>usageMovieKey(title,row.specs?.year??null)),...await deps.linkedKeys(row.id)])];
  }
  const raw=await deps.aggregate(keys,movie?.id);
  const list=(rows:unknown)=>Array.isArray(rows)?rows.map(row=>({key:typeof row._id==='string'?row._id:'other',...usageTotals(row)})):[];
  return {movie:movie??null,totals:usageTotals(raw.totals?.[0]),stages:list(raw.stages),models:list(raw.models),
   generatedAt:new Date().toISOString(),basis:'standard-list-estimate',currency:'USD',
   note:'API javoblaridagi sarf asosidagi taxminiy hisob. Yakuniy to‘lov OpenAI Usage’da. Eski sarflar orqadan hisoblanmaydi.',
   attribution:movie?'Faqat ushbu kinoga bog‘langan amallar. Bir nechta kinoga umumiy sarf umumiy hisobda qoladi.':'Barcha qayd etilgan so‘rovlar, jumladan topilmagan va umumiy amallar.'};
 };
}
export const adminAIUsageService=createAdminAIUsageService();
