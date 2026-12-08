import {apiBaseUrl} from './movies';
export type UsageTotals={calls:number;inputTokens:number;outputTokens:number;totalTokens:number;cachedTokens:number;
 reasoningTokens:number;audioSeconds:number;estimatedUsd:number;unreportedCalls:number;firstAt:string|null;lastAt:string|null};
export type UsageReport={movie:{id:number;title:string}|null;totals:UsageTotals;
 stages:Array<UsageTotals&{key:string}>;models:Array<UsageTotals&{key:string}>;
 generatedAt:string;note:string;attribution:string};
export const usd=(value:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:6}).format(value);
export const tokenCount=(value:number)=>new Intl.NumberFormat('en-US').format(value);
export async function fetchAIUsage(signal:AbortSignal,movieId?:number):Promise<UsageReport>{
 const token=window.localStorage.getItem('moviyai-admin-session');
 if(!token)throw Error('Admin hisobiga qayta kiring.');
 const response=await fetch(`${apiBaseUrl}/api/admin/ai-usage${movieId===undefined?'':`/movies/${movieId}`}`,{
  headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)]),
 });
 const body=await response.json().catch(()=>null);
 if(!response.ok||!body?.ok)throw Error(response.status===401?'Admin hisobiga qayta kiring.':response.status===404?'Kino topilmadi.':'Hisobni yuklab bo‘lmadi. Qayta urinib ko‘ring.');
 return body.data;
}
