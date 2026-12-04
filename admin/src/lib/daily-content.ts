import {apiBaseUrl,type Movie} from './movies';
import type {AdminShort} from './shorts';
export type DailyKind='movies'|'shorts';
export type DailyItem={kind:'movies';id:number;createdAt:string;movie:Movie}|{kind:'shorts';id:string;createdAt:string;short:AdminShort};
export type DailyPage={kind:DailyKind;date:string;timeZone:string;items:DailyItem[];hasMore:boolean;nextCursor:string|null};
export function todayInTashkent(now=new Date()){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function addedTime(value:string){
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return '—';
 return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tashkent',hour:'2-digit',minute:'2-digit'}).format(date);
}
export async function fetchDailyContent(kind:DailyKind,date:string,q:string,cursor:string|null,signal:AbortSignal):Promise<DailyPage>{
 const token=window.localStorage.getItem('moviyai-admin-session');
 if(!token)throw Error('Admin hisobiga qayta kiring.');
 const query=new URLSearchParams({kind,date,q,limit:'12',...(cursor?{cursor}:{})});
 const response=await fetch(`${apiBaseUrl}/api/admin/daily-content?${query}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',
  signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
 const body=await response.json().catch(()=>null);
 if(!response.ok||!body?.ok)throw Error(response.status<500&&typeof body?.error==='string'?body.error:'Ma’lumotlarni yuklab bo‘lmadi. Qayta urinib ko‘ring.');
 return body.data;
}
