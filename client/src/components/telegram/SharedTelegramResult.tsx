'use client';
import {useEffect,useState} from 'react';
import {apiFetch} from '@/api/client';
import {TextMessageBubble} from '@/components/chat/TextMessageBubble';
import {ChatHeader,HEADER_ROW_HEIGHT} from '@/components/chat/ChatHeader';
import {ChatSkeleton} from '@/components/chat/ChatSkeleton';
import {MediaViewer} from '@/components/chat/MediaViewer';
import {VideoModal} from '@/components/chat/VideoModal';
import {useTelegramChrome} from './TelegramFullscreen';
import {useTheme} from '@/components/theme/theme-state';
import {useT} from '@/i18n/useT';
import type {MovieSearchResult,CharacterImage} from '@/types/chat';

type SharedAnswer={text:string;movie:MovieSearchResult|null;characterImages:CharacterImage[];
 recommendations:Array<{text:string;movie:MovieSearchResult;characterImages?:CharacterImage[]}>};
/** This view never opens, creates or saves a recipient conversation. */
export function SharedTelegramResult({token}:{token:string}){
 const {colors}=useTheme(),chrome=useTelegramChrome(),t=useT();
 const unavailable=t('chat.sharedUnavailable');
 const [result,setResult]=useState<SharedAnswer|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();let alive=true;
  void apiFetch<{ok:boolean;result?:SharedAnswer;error?:string}>(`/api/telegram/shared-result/${token}`,{signal:controller.signal,cache:'no-store'})
   .then(data=>{if(!alive)return;if(!data.ok||!data.result)throw Error(data.error||unavailable);setResult(data.result);})
   .catch(reason=>{if(alive)setError(reason instanceof Error?reason.message:unavailable);});
  return()=>{alive=false;controller.abort();};
 },[token,retry,unavailable]);
 return <main className="fixed inset-0 flex flex-col overflow-hidden" style={{backgroundColor:colors.bg,paddingTop:(chrome.active?chrome.back:0)+HEADER_ROW_HEIGHT+8,paddingBottom:Math.max(chrome.bottom,24)}}>
  <ChatHeader/><MediaViewer/><VideoModal/>
  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
  <div className="mx-auto w-full max-w-5xl px-2 md:px-6">
   <p className="px-3.5 pb-4 text-sm" style={{color:colors.textMuted}}>{t('chat.sharedResult')}</p>
   {error?<div role="alert" className="px-3.5 py-4" style={{color:colors.text}}><p>{error}</p><button type="button" className="mt-3 rounded-xl px-4 py-2" style={{backgroundColor:colors.accent,color:colors.textOnAccent}} onClick={()=>{setError('');setRetry(value=>value+1);}}>{t('chat.retry')}</button></div>
    :!result?<ChatSkeleton/>:<>
     <TextMessageBubble text={result.text} role="model" movie={result.movie} characterImages={result.characterImages}/>
     {result.recommendations.map((item,index)=><TextMessageBubble key={index} text={item.text} role="model" movie={item.movie} characterImages={item.characterImages}/>)}
    </>}
  </div>
  </div>
 </main>;
}
