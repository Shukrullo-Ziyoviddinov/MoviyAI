"use client";

import { useEffect, useRef } from 'react';
import { MediaGridBlock } from '@/components/chat/MediaGridBlock';
import { TextMessageBubble } from '@/components/chat/TextMessageBubble';
import { AiWaiting } from '@/components/chat/AiWaiting';
import { AiError } from '@/components/chat/AiError';
import { ChatSkeleton } from '@/components/chat/ChatSkeleton';
import {useT} from '@/i18n/useT';
import { useChat } from '@/components/chat/chat-state';

export function ChatMessageList({topInset,bottomInset,followResize=false}:{topInset:number;bottomInset:number;followResize?:boolean}) {
 const t=useT();
 const {recheck,needsAttachment,paused,messages,sending,streamingText,activeId,error,retry,loading,refreshMedia,progressStage,failureCode}=useChat();
 useEffect(()=>{const timer=setInterval(()=>{void refreshMedia();},60000);return()=>clearInterval(timer);},[refreshMedia]);
 const root=useRef<HTMLDivElement>(null);
 const following=useRef(true);
 const lastUser=messages.filter(item=>item.kind==='text' && item.role!=='model').at(-1)?.id;
 useEffect(()=>{
  const scroller=root.current?.parentElement;
  if(!scroller)return;
  following.current=true;
  const onScroll=()=>{following.current=scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<100;};
  const onWheel=(event:WheelEvent)=>{if(event.deltaY<0)following.current=false;};
  scroller.addEventListener('scroll',onScroll,{passive:true});
  scroller.addEventListener('wheel',onWheel,{passive:true});
  scroller.scrollTop=loading ? 0 : scroller.scrollHeight;
  return()=>{scroller.removeEventListener('scroll',onScroll);scroller.removeEventListener('wheel',onWheel);};
 },[activeId,loading]);
 useEffect(()=>{following.current=true;},[lastUser]);
 useEffect(()=>{
  const frame=requestAnimationFrame(()=>{const scroller=root.current?.parentElement;if(scroller && following.current)scroller.scrollTop=loading ? 0 : scroller.scrollHeight;});
  return()=>cancelAnimationFrame(frame);
 },[messages,streamingText,sending,error,bottomInset,loading]);
 useEffect(()=>{
  const scroller=root.current?.parentElement;if(!followResize||!scroller)return;
  let frame=0;
  const observer=new ResizeObserver(()=>{
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(()=>{if(following.current&&!loading)scroller.scrollTop=scroller.scrollHeight;});
  });
  observer.observe(scroller);
  return()=>{observer.disconnect();cancelAnimationFrame(frame);};
 },[followResize,loading]);
 if(loading) return <div ref={root} aria-busy="true" className="min-h-full w-full" style={{paddingTop:topInset+8,paddingBottom:bottomInset}}><ChatSkeleton/></div>;
 return <div ref={root} aria-busy={sending} className="flex min-h-full w-full flex-col justify-start" style={{paddingTop:topInset+8,paddingBottom:bottomInset}}>
  {messages.map(item=>item.kind==='text'?<TextMessageBubble key={item.id} onReject={!sending&&!loading&&item.id.endsWith("-ai")&&(/^telegram-\d+-ai$/.test(item.id)||messages.some(source=>source.kind==='text'&&source.role==='user'&&source.id===item.id.slice(0,-3)&&!!source.text.trim()))?()=>{recheck(item.id.slice(0,-3),t('chat.movieReject'));}:undefined} text={item.text} role={item.role} movie={item.movie} characterImages={item.characterImages}/>:<MediaGridBlock key={item.id} items={item.items}/>)}
  {sending && (streamingText ? <TextMessageBubble text={streamingText} role="model"/> : <AiWaiting stage={progressStage}/>)}
  {!sending && paused && !error && <p role="status" className="px-4 py-3 text-sm text-neutral-500">{t(needsAttachment?"chat.attachmentRequired":"chat.stopped")}</p>}
  {!sending && error && <AiError message={error} failureCode={failureCode} onRetry={retry} disabled={loading}/>}
 </div>;
}
