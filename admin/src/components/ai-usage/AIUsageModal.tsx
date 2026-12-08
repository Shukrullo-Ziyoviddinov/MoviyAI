'use client';
import {GlobalModal} from '@/components/GlobalModal';
import {tokenCount,usd} from '@/lib/ai-usage';
import {useAIUsage} from './useAIUsage';
const labels:Record<string,string>={recognition:'Kino aniqlash','identity-verification':'Moslikni tekshirish',transcription:'Audio tahlili',
 'movie-facts':'Kino ma’lumotlari','actor-facts':'Aktyor ma’lumotlari',translation:'Tarjima','dub-links':'O‘zbekcha dublaj',
 'watch-links':'Tomosha havolalari','franchise-facts':'Franchise','dictionary-verify':'Janr / davlat','movie-followup':'Qo‘shimcha ma’lumot',
 'conversation-title':'Suhbat nomi','text-chat':'Matnli suhbat',other:'Boshqa'};
export function AIUsageModal({onClose,movieId,title}:{onClose:()=>void;movieId?:number;title:string}){
 const {data,loading,error,refresh}=useAIUsage(true,movieId),total=data?.totals;
 return <GlobalModal open title={title} onClose={onClose} wide>
  <div className="flex items-start justify-between gap-4">
   <div><p className="text-xs text-[#9CA3AF]">Jami taxminiy API xarajati · USD</p>
    <p className="mt-1 text-3xl font-bold tabular-nums text-[#F3F4F6]">{total?.calls?usd(total.estimatedUsd):'—'}</p>
   </div>
   <button type="button" disabled={loading} onClick={refresh} className="rounded-lg bg-[#101624] px-3 py-2 text-xs text-[#D1D5DB] disabled:opacity-50">{loading?'Yuklanmoqda…':'Yangilash'}</button>
  </div>
  {error&&<p role="alert" className="mt-4 text-sm text-red-400">{error}</p>}
  {!data&&!error&&<div role="status" className="mt-5 h-24 animate-pulse rounded-xl bg-[#101624]" aria-label="Hisob yuklanmoqda"/>}
  {data&&total&&<>
   {!total.calls?<p className="mt-5 rounded-xl bg-[#101624] p-4 text-sm text-[#9CA3AF]">{movieId?'Ushbu kino uchun xarajat hali qayd etilmagan.':'Hali API xarajatlari qayd etilmagan.'} Hisob yuritish yoqilishidan oldingi sarflar mavjud emas.</p>:<>
    <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
     {[['So‘rovlar',tokenCount(total.calls)],['Kirish tokenlari',tokenCount(total.inputTokens)],['Chiqish tokenlari',tokenCount(total.outputTokens)],['Jami tokenlar',tokenCount(total.totalTokens)]].map(([label,value])=>
      <div key={label} className="rounded-xl border border-[rgba(40,70,130,0.35)] bg-[#101624] p-3"><p className="text-xs text-[#9CA3AF]">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums text-[#F3F4F6]">{value}</p></div>)}
    </div>
    <p className="mt-3 text-xs leading-5 text-[#9CA3AF]">Kesh: {tokenCount(total.cachedTokens)} · Fikrlash: {tokenCount(total.reasoningTokens)} · Audio: {Math.round(total.audioSeconds)} soniya. Kesh va fikrlash tokenlari yuqoridagi tokenlarga allaqachon kirgan.</p>
    {total.unreportedCalls>0&&<p className="mt-3 rounded-lg bg-amber-400/10 p-3 text-xs leading-5 text-amber-200">{total.unreportedCalls} ta so‘rov uchun to‘liq sarf qaytmagan. Ko‘rsatilgan summa faqat ma’lum xarajat; yakuniy summa yuqoriroq bo‘lishi mumkin.</p>}
    <div className="mt-6 overflow-x-auto rounded-xl border border-[rgba(40,70,130,0.35)]">
     <table className="w-full min-w-[460px] text-left text-sm"><thead className="bg-[#101624] text-xs text-[#9CA3AF]"><tr>
      <th className="px-3 py-3 font-medium">Bosqich</th><th className="px-3 py-3 text-right font-medium">So‘rov</th><th className="px-3 py-3 text-right font-medium">Token</th><th className="px-3 py-3 text-right font-medium">Taxminiy USD</th>
     </tr></thead><tbody>{data.stages.map(row=><tr key={row.key} className="border-t border-[rgba(40,70,130,0.25)] text-[#D1D5DB]">
      <td className="px-3 py-3">{labels[row.key]??row.key}</td><td className="px-3 py-3 text-right tabular-nums">{tokenCount(row.calls)}</td><td className="px-3 py-3 text-right tabular-nums">{tokenCount(row.totalTokens)}</td><td className="px-3 py-3 text-right tabular-nums">{usd(row.estimatedUsd)}{row.unreportedCalls?' + ?':''}</td>
     </tr>)}</tbody></table>
    </div>
    <div className="mt-4 grid gap-2 sm:grid-cols-2">{data.models.map(row=><div key={row.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#101624] px-3 py-2 text-xs text-[#9CA3AF]"><span>{row.key} · {row.calls} so‘rov</span><span className="font-semibold tabular-nums text-[#F3F4F6]">{usd(row.estimatedUsd)}</span></div>)}</div>
   </>}
   <div className="mt-5 space-y-1 text-xs leading-5 text-[#6B7280]"><p>{data.note}</p><p>{data.attribution}</p><p>Yangilangan: {new Date(data.generatedAt).toLocaleString('uz-UZ',{timeZone:'Asia/Tashkent'})}</p></div>
  </>}
 </GlobalModal>;
}
