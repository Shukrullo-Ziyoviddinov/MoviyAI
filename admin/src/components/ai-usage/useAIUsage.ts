'use client';
import {useEffect,useState} from 'react';
import {fetchAIUsage,type UsageReport} from '@/lib/ai-usage';

export function useAIUsage(active:boolean,movieId?:number){
 const [data,setData]=useState<UsageReport|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!active)return;
  const abort=new AbortController();let busy=false;
  async function load(){
   if(busy||abort.signal.aborted)return;busy=true;setLoading(true);setError('');
   try{const result=await fetchAIUsage(abort.signal,movieId);if(!abort.signal.aborted)setData(result);}
   catch(reason){if(!abort.signal.aborted)setError(reason instanceof Error?reason.message:'Hisob yuklanmadi.');}
   finally{busy=false;if(!abort.signal.aborted)setLoading(false);}
  }
  const timer=setTimeout(()=>void load(),0);
  const interval=setInterval(()=>{if(document.visibilityState==='visible')void load();},60000);
  return()=>{clearTimeout(timer);clearInterval(interval);abort.abort();};
 },[active,movieId,revision]);
 return {data,loading,error,refresh:()=>setRevision(value=>value+1)};
}
