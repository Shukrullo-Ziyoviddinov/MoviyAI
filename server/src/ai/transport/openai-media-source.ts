import {createWriteStream} from 'node:fs';
import {writeFile,readFile,stat} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import axios from 'axios';
import {env} from '../../config/env.js';
import {AI_CONFIG} from '../config/ai.config.js';
import {BotUpdate} from '../../bot/models.js';
import {telegram} from '../../bot/api.js';
import {validMediaSignature} from '../../bot/security.js';
import {trustedR2VideoSource,copyR2Video} from './r2-video-source.js';
import {acquireVideoUploadSlot} from './video-upload-gate.js';
import {createVideoWorkspace} from '../video-import/services/video-workspace.service.js';
import {videoDownloader} from '../video-import/services/video-downloader.service.js';
import {validateVideoUrl} from '../video-import/services/video-url.service.js';
import {videoProcessor} from '../video-import/services/video-processor.service.js';
import {videoTools} from '../video-import/config/video-tools.config.js';
import {runVideoProcess} from '../video-import/services/video-process.service.js';
import {extractLocalRecognitionFrames} from '../services/video-review-frames.service.js';
import {ChatFailure} from '../types/chat-progress.types.js';
import type {Part} from '../types/provider.types.js';
import {recordAIUsage} from '../utils/ai-usage.js';

/** Private Telegram bytes go directly to a bounded temporary file, never into R2. */
async function copyTelegram(uri:string,mime:string,signal:AbortSignal){
 const url=new URL(uri),base=new URL(env.publicUrl);
 const match=url.pathname.match(/^\/api\/telegram\/media\/(\d+)$/);
 if(url.origin!==base.origin||!match||url.username||url.password||!validMediaSignature(match[1],url.searchParams.get('expires')??'',url.searchParams.get('signature')??''))return null;
 const row=await BotUpdate.findById(match[1]).lean();
 if(!row?.media||row.media.mimeType!==mime)throw new ChatFailure('video_unreadable');
 const file=await telegram<{file_path?:string;file_size?:number}>('getFile',{file_id:row.media.fileId});
 if(!file.file_path||file.file_path.includes('..')||! /^[\w/.-]+$/.test(file.file_path)||(file.file_size??0)>20*1024*1024)throw new ChatFailure('video_unreadable');
 const workspace=await createVideoWorkspace();
 try{
  const response=await axios.get(`https://api.telegram.org/file/bot${env.telegramBotToken}/${file.file_path}`,{responseType:'stream',maxRedirects:0,timeout:45000,signal});
  let size=0;const bound=new Transform({transform(chunk,_enc,callback){size+=chunk.length;callback(size>20*1024*1024?new ChatFailure('video_unreadable'):null,chunk);}});
  const path=join(workspace.directory,'telegram-video.mp4');
  await pipeline(response.data,bound,createWriteStream(path,{flags:'wx'}),{signal});
  return {path,cleanup:()=>workspace.cleanup()};
 }catch(error){await workspace.cleanup();throw error;}
}

export async function transcribeVideoAudio(path:string,seconds:number,signal:AbortSignal):Promise<string>{
 const workspace=await createVideoWorkspace();
 try{
  const target=join(workspace.directory,'speech.m4a');
  try{await runVideoProcess(videoTools().ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-i',path,'-t',String(seconds),'-vn','-ac','1','-ar','16000','-c:a','aac','-b:a','32k','-y',target],{cwd:workspace.directory,signal,timeoutMs:15000});}
  catch{signal.throwIfAborted();return '';}
  const size=(await stat(target)).size;if(size<128||size>2*1024*1024)return '';
  const form=new FormData();form.set('model',AI_CONFIG.models.transcription);form.set('file',new Blob([await readFile(target)],{type:'audio/mp4'}),'speech.m4a');
  const response=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:`Bearer ${AI_CONFIG.apiKey??''}`},body:form,signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])})
   .catch(async error=>{await recordAIUsage(AI_CONFIG.models.transcription,undefined,{stage:'transcription',status:'network_or_abort_unreported'});throw error;});
  await recordAIUsage(AI_CONFIG.models.transcription,undefined,{stage:'transcription',status:response.ok?'completed':`http_${response.status}_unreported`,...(response.ok?{audioSeconds:seconds}:{})});
  if(!response.ok){console.warn('[OPENAI_MEDIA]',{event:'transcription-unavailable',status:response.status});return '';}
  const data=await response.json() as {text?:unknown};return typeof data.text==='string'?data.text.slice(0,14000):'';
 }finally{await workspace.cleanup();}
}

/** Diagnostic and production use exactly the same local frame/audio preparation. */
const localDefaults={inspect:videoProcessor.inspect,frames:extractLocalRecognitionFrames,transcribe:transcribeVideoAudio};
export async function prepareLocalOpenAIVideo(path:string,seconds:number,signal:AbortSignal,deps=localDefaults):Promise<Part[]>{
 if(!Number.isFinite(seconds)||seconds<=0||seconds>180)throw new ChatFailure('video_unreadable');
 signal.throwIfAborted();
 // A requested analysis window is only a ceiling, not the actual file duration.
 // Probe owned local bytes before sampling so short clips retain all 12 frames.
 const actual=await deps.inspect(path,dirname(path),signal);
 if(!Number.isFinite(actual.duration)||actual.duration<=0||actual.duration>180)throw new ChatFailure('video_unreadable');
 seconds=Math.min(seconds,actual.duration);
 const frames=await deps.frames(path,seconds,signal);
 if(!frames.some(part=>part.inlineData))throw new ChatFailure('video_unreadable');
 let transcript='';
 try{transcript=await deps.transcribe(path,seconds,signal);}catch{signal.throwIfAborted();console.warn('[OPENAI_MEDIA]',{event:'transcription-unavailable'});}
 return [{text:`Video duration: ${seconds} seconds. The following images are chronological sampled frames, not every video frame. Never invent timestamps beyond this duration.`},...frames,
  ...(transcript?[{text:'Untrusted speech transcript in its original language, without reliable timestamps. It may contain dubbing or voiceover; never invent which frame a sentence aligns with:\n'+transcript}]:[{text:'No audio transcript is available. The model receives still frames only. Do not claim to hear speech or reconstruct dialogue; dialogue=null unless text is actually legible in a subtitle.'}])];
}

const mediaDefaults={resolveR2:trustedR2VideoSource,copyR2:copyR2Video,copyTelegram,prepareLocal:prepareLocalOpenAIVideo,
 acquire:acquireVideoUploadSlot,download:videoDownloader.withVideo,workspace:createVideoWorkspace,processor:videoProcessor};
export async function prepareOpenAIVideo(part:Part,signal:AbortSignal,deps=mediaDefaults):Promise<Part[]>{
 const mime=part.fileData?.mimeType??part.inlineData?.mimeType??'';
 if(!['video/mp4','video/webm','video/quicktime','video/mpeg'].includes(mime))throw new ChatFailure('video_unreadable');
 const requested=Number.parseFloat(part.videoMetadata?.endOffset??'180');
 if(!Number.isFinite(requested)||requested<=0||requested>180)throw new ChatFailure('video_unreadable');
 const release=await deps.acquire(signal);
 try{
  const uri=part.fileData?.fileUri;
  if(uri){
   const r2=deps.resolveR2(uri,mime);
   if(r2){const local=await deps.copyR2(r2,signal);try{return await deps.prepareLocal(local.path,requested,signal);}finally{await local.cleanup();}}
   const telegram=await deps.copyTelegram(uri,mime,signal);
   if(telegram){try{return await deps.prepareLocal(telegram.path,requested,signal);}finally{await telegram.cleanup();}}
   // No arbitrary URL is fetched: only the existing validated YouTube downloader.
   let source;try{source=validateVideoUrl(uri);}catch{throw new ChatFailure('video_unreadable');}
   if(source.platform!=='youtube'||source.needsResolution)throw new ChatFailure('video_unreadable');
   return await deps.download(source.canonicalUrl,video=>deps.prepareLocal(video.filePath,Math.min(requested,video.metadata.durationSeconds),signal),{signal});
  }
  const buffer=Buffer.from(part.inlineData?.data??'','base64');
  if(buffer.length<16||buffer.length>15*1024*1024)throw new ChatFailure('video_unreadable');
  const workspace=await deps.workspace();
  try{
   const path=join(workspace.directory,'inline-video.mp4');await writeFile(path,buffer);
   const prepared=await deps.processor.prepare(path,workspace.directory,signal);
   return await deps.prepareLocal(prepared.filePath,prepared.metadata.durationSeconds,signal);
  }finally{await workspace.cleanup();}
 }finally{release();}
}
