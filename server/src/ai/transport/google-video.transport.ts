import {setTimeout as delay} from 'node:timers/promises';
import type {GoogleGenAI,Part,GenerateContentParameters} from '@google/genai';
import {ChatFailure} from '../types/chat-progress.types.js';
import {trustedR2VideoSource,copyR2Video,type R2VideoSource} from './r2-video-source.js';
import {acquireVideoUploadSlot} from './video-upload-gate.js';

type Request=GenerateContentParameters&{contents:Array<{role:string;parts:Part[]}>};
type State={source:R2VideoSource;name?:string;uri?:string;ready?:boolean;pending?:Promise<string>};
const defaults={resolve:trustedR2VideoSource,copy:copyR2Video,acquire:acquireVideoUploadSlot,
 wait:(ms:number,signal:AbortSignal)=>delay(ms,undefined,{signal})};

/** Changes only fileUri after an R2 video HTTP 400. Model/prompt/schema/frames stay intact. */
export function createGoogleVideoTransport(ai:Pick<GoogleGenAI,'models'|'files'>,deadline:AbortSignal,deps=defaults){
 const states=new Map<string,State>();
 let closed=false;
 async function prepare(state:State,signal:AbortSignal):Promise<string>{
  if(state.ready&&state.uri)return state.uri;
  if(state.pending)return state.pending;
  state.pending=(async()=>{
   const release=await deps.acquire(signal);
   let local:Awaited<ReturnType<typeof copyR2Video>>|undefined;
   try{
    if(!state.name){
     local=await deps.copy(state.source,signal);signal.throwIfAborted();
     const file=await ai.files.upload({file:local.path,config:{mimeType:state.source.mimeType,abortSignal:signal}});
     // Remember the handle before any abort/poll: later retries must not re-upload it.
     if(!file.name)throw new ChatFailure('video_unreadable');state.name=file.name;
    }
    for(;;){
     signal.throwIfAborted();
     const file=await ai.files.get({name:state.name,config:{abortSignal:signal}});
     if(file.state==='ACTIVE'&&file.uri){state.uri=file.uri;state.ready=true;console.info('[VIDEO_TRANSPORT]',{event:'files-fallback-ready'});return file.uri;}
     if(file.state!=='PROCESSING')throw new ChatFailure('video_unreadable');
     await deps.wait(1500,signal);
    }
   }finally{
    try{await local?.cleanup();}catch{console.warn('[VIDEO_TRANSPORT]',{event:'local-cleanup-pending'});}
    finally{release();}
   }
  })();
  try{return await state.pending;}finally{state.pending=undefined;}
 }
 function eligible(part:Part){
  const file=part.fileData;
  return file?.fileUri&&file.mimeType?.startsWith('video/')?deps.resolve(file.fileUri,file.mimeType):null;
 }
 async function rewrite(request:Request,signal:AbortSignal){
  const contents=await Promise.all(request.contents.map(async content=>({...content,parts:await Promise.all(content.parts.map(async part=>{
   const source=eligible(part),state=source?states.get(source.key):undefined;
   return state?{...part,fileData:{...part.fileData,fileUri:await prepare(state,signal)}}:part;
  }))})));
  return {...request,contents};
 }
 return {
  async generate(request:Request){
   if(closed)throw new ChatFailure('stopped');
   const signal=request.config?.abortSignal?AbortSignal.any([deadline,request.config.abortSignal]):deadline;
   signal.throwIfAborted();
   const effective=states.size?await rewrite(request,signal):request;
   signal.throwIfAborted();
   try{return await ai.models.generateContent(effective);}catch(error){
    signal.throwIfAborted();
    if((error as {status?:number})?.status!==400)throw error;
    let added=false;
    for(const content of request.contents)for(const part of content.parts){
     const source=eligible(part);
     if(source&&!states.has(source.key)){states.set(source.key,{source});added=true;}
    }
    if(!added)throw error;
    console.info('[VIDEO_TRANSPORT]',{event:'files-fallback-started',reason:'r2-http-400'});
    const rewritten=await rewrite(request,signal);
    signal.throwIfAborted();
    return ai.models.generateContent(rewritten);
   }
  },
  async dispose(){
   if(closed)return;closed=true;
   for(const state of states.values())if(state.name){
    const cleanupSignal=AbortSignal.timeout(8000);
    for(let attempt=0;attempt<2;attempt++)try{
     await ai.files.delete({name:state.name,config:{abortSignal:cleanupSignal}});break;
    }catch(error){
     if((error as {status?:number})?.status===404)break;
     if(attempt===0&&!cleanupSignal.aborted){await deps.wait(300,cleanupSignal).catch(()=>{});continue;}
     console.warn('[VIDEO_TRANSPORT]',{event:'google-file-cleanup-pending'});
    }
   }
  },
 };
}
