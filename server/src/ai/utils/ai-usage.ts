import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomUUID} from 'node:crypto';
import {AIUsageRecord} from '../models/ai-usage.model.js';

export type TokenUsage={input_tokens?:number;output_tokens?:number;total_tokens?:number;
 input_tokens_details?:{cached_tokens?:number};output_tokens_details?:{reasoning_tokens?:number}};
type Movie={title:string;year:number|null;catalogId?:number};
type RecordRow={id:string;kind:string;scopeId:string;runId:string;movieKey:string|null;[key:string]:unknown};
type Sink=(row:RecordRow)=>Promise<void>;
type Scope={id:string;kind:string;runId:string;movies:Map<string,Movie>;rows:RecordRow[];sink:Sink;memo:Map<string,Promise<unknown>>};
const scopes=new AsyncLocalStorage<Scope>(),stages=new AsyncLocalStorage<string>();
export const withoutAIUsage=<T>(work:()=>T):T=>scopes.exit(work);
export const withIndependentAIUsage=<T>(kind:string,work:()=>Promise<T>,id:string,movie?:Movie,sink?:Sink)=>withoutAIUsage(()=>withAIUsage(kind,work,id,movie,sink));
export const aiUsageStage=<T>(stage:string,work:()=>T)=>stages.run(stage,work);
/** Operation-local only: never reuse another user's response or cache failures. */
export async function memoAIHelper<T>(key:string,signal:AbortSignal|undefined,work:()=>Promise<T>):Promise<T>{
 signal?.throwIfAborted();const scope=scopes.getStore();if(!scope)return work();
 let pending=scope.memo.get(key) as Promise<T>|undefined;
 if(!pending){pending=work();scope.memo.set(key,pending);pending.catch(()=>scope.memo.delete(key));}
 const result=await pending;signal?.throwIfAborted();return structuredClone(result);
}
const number=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:0;
export function estimatedTokenCost(model:string,u:TokenUsage):number|null{
 const rate=model==='gpt-6.2-sol'?[2,0.1,10]:model==='gpt-6-luna'?[0.1,0.01,0.5]:null;
 if(!rate)return null;
 const input=number(u.input_tokens),cached=Math.min(input,number(u.input_tokens_details?.cached_tokens));
 const multiplier=input>272000?2:1,outputMultiplier=input>272000?1.5:1;
 // Output already includes reasoning. Never charge reasoning a second time.
 return ((input-cached)*rate[0]*multiplier+cached*rate[1]*multiplier+number(u.output_tokens)*rate[2]*outputMultiplier)/1e6;
}
async function persist(row:RecordRow){
 if(AIUsageRecord.db.readyState!==1)return;
 await AIUsageRecord.updateOne({_id:row.id},{$setOnInsert:{kind:row.kind,scopeId:row.scopeId,runId:row.runId,movieKey:row.movieKey,record:row}},{upsert:true,maxTimeMS:1500});
}
async function emit(row:RecordRow,sink:Sink){
 console.info('[AI_USAGE]',row);
 try{await sink(row);}catch{console.warn('[AI_USAGE]',{event:'persistence-failed',runId:row.runId});}
}
export function noteAIUsageMovie(movie:Movie){
 const scope=scopes.getStore();if(!scope)return;
 const key=createHash('sha256').update(movie.title.normalize('NFKC').toLowerCase().trim()+'|'+(movie.year??'')).digest('hex');
 scope.movies.set(key,{title:movie.title,year:movie.year,...(movie.catalogId?{catalogId:movie.catalogId}:{})});
}
export async function recordAIUsage(model:string,usage:TokenUsage|undefined,options:{stage?:string;responseId?:string;status?:string;audioSeconds?:number}={}){
 const scope=scopes.getStore(),runId=scope?.runId??randomUUID();
 const audio=options.audioSeconds!==undefined,hasTokens=typeof usage?.input_tokens==='number'&&typeof usage.output_tokens==='number';
 const row:RecordRow={id:options.responseId??randomUUID(),kind:'call',scopeId:scope?.id??runId,runId,
  movieKey:scope?.movies.size===1?[...scope.movies.keys()][0]:null,scopeKind:scope?.kind??'unscoped',
  stage:options.stage??stages.getStore()??'other',model,status:options.status??'completed',
  usageReported:hasTokens||audio,inputTokens:number(usage?.input_tokens),outputTokens:number(usage?.output_tokens),
  cachedTokens:number(usage?.input_tokens_details?.cached_tokens),reasoningTokens:number(usage?.output_tokens_details?.reasoning_tokens),
  estimatedUsd:audio?number(options.audioSeconds)/60*0.0045:hasTokens?estimatedTokenCost(model,usage!):null,
  ...(audio?{audioSeconds:options.audioSeconds}:{}),priceBasis:'standard-list-estimate-2026-12-08',
 };
 scope?.rows.push(row);await emit(row,scope?.sink??persist);
}
export async function withAIUsage<T>(kind:string,work:()=>Promise<T>,id:string= randomUUID(),movie?:Movie,sink:Sink=persist):Promise<T>{
 if(scopes.getStore()){if(movie)noteAIUsageMovie(movie);return work();}
 const scope:Scope={id,kind,runId:randomUUID(),movies:new Map(),rows:[],sink,memo:new Map()};
 return scopes.run(scope,async()=>{
  if(movie)noteAIUsageMovie(movie);let outcome='failed';
  try{const value=await work();outcome='finished';return value;}finally{
   const inputTokens=scope.rows.reduce((s,r)=>s+number(r.inputTokens),0),outputTokens=scope.rows.reduce((s,r)=>s+number(r.outputTokens),0);
   const incomplete=scope.rows.some(r=>r.estimatedUsd===null);
   await emit({id:scope.runId,kind:'summary',scopeId:id,runId:scope.runId,movieKey:scope.movies.size===1?[...scope.movies.keys()][0]:null,
    scopeKind:kind,outcome,movies:[...scope.movies].map(([movieKey,movie])=>({movieKey,...movie})),calls:scope.rows.length,inputTokens,outputTokens,totalTokens:inputTokens+outputTokens,
    estimatedUsd:scope.rows.reduce((s,r)=>s+number(r.estimatedUsd),0),incomplete,
    stages:Object.fromEntries([...new Set(scope.rows.map(r=>String(r.stage)))].map(stage=>[stage,{
     calls:scope.rows.filter(r=>r.stage===stage).length,estimatedUsd:scope.rows.filter(r=>r.stage===stage).reduce((s,r)=>s+number(r.estimatedUsd),0),
    }])),priceBasis:'standard-list-estimate-2026-12-08'},sink);
  }
 });
}
