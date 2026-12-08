'use client';
import {useState} from 'react';
import {useAdminAuth} from '@/components/auth/AdminAuthProvider';
import {usd} from '@/lib/ai-usage';
import {useAIUsage} from './useAIUsage';
import {DollarIcon} from './DollarIcon';
import {AIUsageModal} from './AIUsageModal';
export function AIUsageSummary(){
 const {name}=useAdminAuth();const {data,loading,error}=useAIUsage(!!name),[open,setOpen]=useState(false);
 return <><button type="button" onClick={()=>setOpen(true)} disabled={!name}
  className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-amber-300/15 bg-amber-300/5 px-4 py-3 text-left sm:w-auto lg:ml-auto">
  <span className="text-amber-300"><DollarIcon/></span><span><span className="block text-xs text-[#9CA3AF]">Jami AI xarajati · taxminiy</span>
   <span className="block text-lg font-semibold tabular-nums text-[#F3F4F6]">{error?'Hisob yuklanmadi':data?.totals.calls?`${usd(data.totals.estimatedUsd)}${data.totals.unreportedCalls?' + ?':''}`:loading?'Yuklanmoqda…':'Ma’lumot yo‘q'}</span>
  </span></button>
  {open&&<AIUsageModal title="Barcha API xarajatlari" onClose={()=>setOpen(false)}/>}
 </>;
}
