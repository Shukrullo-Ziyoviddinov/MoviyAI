import {readFile,stat} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import type {Part} from '../types/provider.types.js';
import {copyR2Video,trustedR2VideoSource} from '../transport/r2-video-source.js';
import {acquireVideoUploadSlot} from '../transport/video-upload-gate.js';
import {videoTools} from '../video-import/config/video-tools.config.js';
import {runVideoProcess} from '../video-import/services/video-process.service.js';
import {createVideoWorkspace} from '../video-import/services/video-workspace.service.js';

export function reviewFrameTimes(seconds:number,preferred?:number[]){
 if(!Number.isFinite(seconds)||seconds<=0||seconds>180)return [];
 const supplied=(preferred??[]).filter(time=>Number.isFinite(time)&&time>=0&&time<seconds);
 if(supplied.length)return [...new Set(supplied.map(time=>Math.floor(time*1000)/1000))].slice(0,4);
 return [...new Set([0.08,0.33,0.62,0.88].map(fraction=>Math.floor(seconds*fraction*1000)/1000))];
}
/** Local bounded JPEGs; FFmpeg never receives a remote URL or application secrets. */
export async function extractLocalReviewFrames(path:string,seconds:number,signal:AbortSignal,preferred?:number[]):Promise<Part[]>{
 const times=reviewFrameTimes(seconds,preferred);if(!times.length)return [];
 return extractFrameSet(path,times,signal,640);
}
/** Twelve chronological frames for the OpenAI video input, kept out of MongoDB. */
export function extractLocalRecognitionFrames(path:string,seconds:number,signal:AbortSignal):Promise<Part[]>{
 if(!Number.isFinite(seconds)||seconds<=0||seconds>180)return Promise.resolve([]);
 return extractFrameSet(path,Array.from({length:12},(_,index)=>Math.max(0,seconds*(index+0.5)/12)),signal,960);
}
async function extractFrameSet(path:string,times:number[],signal:AbortSignal,width:number):Promise<Part[]>{
 const workspace=await createVideoWorkspace();
 try{
  const parts:Part[]=[];
  for(const [index,time] of times.entries()){
   signal.throwIfAborted();const target=join(workspace.directory,`frame-${index}.jpg`);
   await runVideoProcess(videoTools().ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-threads','1','-protocol_whitelist','file',
    '-ss',String(time),'-i',path,'-frames:v','1','-an','-sn','-dn','-vf',`scale='min(${width},iw)':'min(${width},ih)':force_original_aspect_ratio=decrease,format=yuvj420p`,
    '-filter_threads','1','-threads','1','-q:v','3','-y',target],{cwd:dirname(target),signal,timeoutMs:8000});
   // Audio may outlast the final video frame. Keep earlier decoded frames when
   // FFmpeg reaches EOF successfully without producing this final JPEG.
   const output=await stat(target).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
   if(!output)continue;
   const size=output.size;if(size<16||size>512*1024)throw Error('INVALID_REVIEW_FRAME');
   parts.push({text:`Review frame ${index}, video time ${time} seconds.`},{inlineData:{mimeType:'image/jpeg',data:(await readFile(target)).toString('base64')}});
  }
  return parts;
 }finally{await workspace.cleanup();}
}
/** Only the private media object already accepted by our upload flow is eligible. */
export async function videoReviewFrames(uri:string,mime:string,seconds:number,signal:AbortSignal,preferred?:number[]):Promise<Part[]>{
 const source=trustedR2VideoSource(uri,mime);if(!source||!reviewFrameTimes(seconds).length)return [];
 const release=await acquireVideoUploadSlot(signal);let local:Awaited<ReturnType<typeof copyR2Video>>|undefined;
 try{local=await copyR2Video(source,signal);return await extractLocalReviewFrames(local.path,seconds,signal,preferred);}
 finally{try{await local?.cleanup();}finally{release();}}
}
