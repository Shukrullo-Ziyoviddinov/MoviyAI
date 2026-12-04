'use client';
import {useEffect,useRef,useState} from 'react';
import {useAdminAuth} from '@/components/auth/AdminAuthProvider';
import {usePageSearch} from '@/components/search/page-search';
import {fetchDailyContent,todayInTashkent,type DailyItem,type DailyKind} from '@/lib/daily-content';
import {DailyContentCards} from './DailyContentCards';

export function DailyContent(){
 const {name}=useAdminAuth(),{query}=usePageSearch();
 const [kind,setKind]=useState<DailyKind>('movies'),[date,setDate]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{let alive=true;queueMicrotask(()=>{if(alive)setDate(todayInTashkent());});return()=>{alive=false;};},[]);
 return <div className="mt-6 rounded-[20px] border border-[rgba(40,70,130,0.35)] bg-[#070A12] p-5">
  <div className="flex flex-wrap items-center justify-between gap-4">
   <div className="flex gap-2" role="group" aria-label="Kontent turi">
    {(['movies','shorts'] as const).map(value=><button key={value} type="button" aria-pressed={kind===value} onClick={()=>setKind(value)}
     className={`rounded-xl border px-5 py-2.5 text-sm font-semibold transition-colors ${kind===value?'border-[#1E4FD6] bg-[#1E4FD6] text-white':'border-[rgba(40,70,130,0.35)] bg-[#101624] text-[#9CA3AF] hover:text-white'}`}>{value==='movies'?'Kinolar':'Shorts'}</button>)}
   </div>
   <div className="flex flex-wrap items-center gap-2">
    <label className="flex items-center gap-2 text-sm text-[#9CA3AF]">Kun
     <input type="date" aria-label="Qo‘shilgan kun" min="2000-01-01" max="2099-12-31" value={date} onChange={event=>setDate(event.target.value)}
      className="min-w-0 rounded-xl border border-[rgba(40,70,130,0.35)] bg-[#101624] px-3 py-2.5 text-[#F3F4F6] [color-scheme:dark]"/>
    </label>
    <button type="button" onClick={()=>setDate(todayInTashkent())} className="rounded-xl bg-[#101624] px-3 py-2.5 text-sm text-[#F3F4F6]">Bugun</button>
    <button type="button" onClick={()=>setRevision(value=>value+1)} className="rounded-xl bg-[#101624] px-3 py-2.5 text-sm text-[#F3F4F6]">Yangilash</button>
   </div>
  </div>
  <p className="mb-5 mt-3 text-xs text-[#6B7280]">Bazaga qo‘shilgan kun bo‘yicha · Toshkent vaqti</p>
  {!name?<p className="py-4 text-sm text-[#6B7280]">Ro‘yxatni ko‘rish uchun admin hisobiga kiring.</p>
   :!date?<p className="py-4 text-sm text-[#6B7280]">Kunni tanlang.</p>
   :<DailyList key={`${name}:${kind}:${date}:${query.trim()}:${revision}`} kind={kind} date={date} query={query.trim()} onChanged={()=>setRevision(value=>value+1)}/>}
 </div>;
}
function DailyList({kind,date,query,onChanged}:{kind:DailyKind;date:string;query:string;onChanged:()=>void}){
 const [items,setItems]=useState<DailyItem[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [cursor,setCursor]=useState<string|null>(null),[hasMore,setHasMore]=useState(false);
 const controller=useRef<AbortController|null>(null),busy=useRef(false);
 const removed=useRef(new Set<string>());
 useEffect(()=>{
  const abort=new AbortController();controller.current=abort;busy.current=true;
  const timer=setTimeout(()=>{void fetchDailyContent(kind,date,query,null,abort.signal).then(page=>{
   if(!abort.signal.aborted){setItems(page.items);setCursor(page.nextCursor);setHasMore(page.hasMore);}
  }).catch(reason=>{if(!abort.signal.aborted)setError(reason instanceof Error?reason.message:'Ro‘yxat yuklanmadi.');})
   .finally(()=>{busy.current=false;if(!abort.signal.aborted)setLoading(false);});},200);
  return()=>{clearTimeout(timer);abort.abort();};
 },[kind,date,query]);
 async function more(){
  const signal=controller.current?.signal;if(busy.current||!signal||signal.aborted)return;
  busy.current=true;setLoading(true);setError('');
  try{
   const page=await fetchDailyContent(kind,date,query,cursor,signal);
   if(!signal.aborted){setItems(old=>[...old,...page.items.filter(item=>!removed.current.has(`${item.kind}:${item.id}`)&&!old.some(existing=>existing.kind===item.kind&&existing.id===item.id))]);setCursor(page.nextCursor);setHasMore(page.hasMore);}
  }catch(reason){if(!signal.aborted)setError(reason instanceof Error?reason.message:'Ro‘yxat yuklanmadi.');}
  finally{busy.current=false;if(!signal.aborted)setLoading(false);}
 }
 return <div aria-busy={loading}>
  <DailyContentCards items={items} loading={loading} onChanged={onChanged} onDeleted={item=>{
   removed.current.add(`${item.kind}:${item.id}`);setItems(old=>old.filter(row=>row.kind!==item.kind||row.id!==item.id));
  }} onShortSaved={short=>setItems(old=>old.map(row=>row.kind==='shorts'&&row.id===short.id?{...row,short}:row))}/>
  {!loading&&!items.length&&!error&&<p className="py-8 text-center text-sm text-[#6B7280]">{query?'Qidiruvga mos natija topilmadi.':`Tanlangan kunda ${kind==='movies'?'kino':'Shorts'} qo‘shilmagan.`}</p>}
  {error&&<p role="alert" className="mt-4 text-sm text-red-400">{error}</p>}
  {(hasMore||error)&&<button type="button" disabled={loading} onClick={()=>void more()} className="mx-auto mt-5 block rounded-xl bg-[#1E4FD6] px-5 py-2.5 text-sm text-white disabled:opacity-50">{loading?'Yuklanmoqda…':error?'Qayta urinish':'Yana yuklash'}</button>}
 </div>;
}
