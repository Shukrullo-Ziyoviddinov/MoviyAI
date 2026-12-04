import {createWriteStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {GetObjectCommand} from '@aws-sdk/client-s3';
import {getR2Client} from '../../services/r2.service.js';
import {env} from '../../config/env.js';
import {CHAT_VIDEO} from '../config/chat-video.config.js';
import {ChatFailure} from '../types/chat-progress.types.js';
import {createVideoWorkspace} from '../video-import/services/video-workspace.service.js';

export type R2VideoSource={key:string;mimeType:string};
async function cleanupWorkspace(workspace:Awaited<ReturnType<typeof createVideoWorkspace>>){
 for(let attempt=0;attempt<2;attempt++)try{await workspace.cleanup();return;}catch{
  if(attempt===1)console.warn('[VIDEO_TRANSPORT]',{event:'local-cleanup-pending'});
 }
}
/** Resolve only our own generated video paths, never arbitrary external URLs. */
export function trustedR2VideoSource(uri:string,mimeType:string,endpoint=env.r2Endpoint,bucket=env.r2Bucket):R2VideoSource|null{
 if(!CHAT_VIDEO.mimeTypes.includes(mimeType as typeof CHAT_VIDEO.mimeTypes[number])||!endpoint||!bucket)return null;
 try{
  const url=new URL(uri),base=new URL(endpoint);
  if(url.protocol!=='https:'||base.protocol!=='https:'||url.username||url.password||url.hash)return null;
  let path=decodeURIComponent(url.pathname),key:string;
  if(url.origin===base.origin&&path.startsWith(`/${bucket}/`))key=path.slice(bucket.length+2);
  else if(url.hostname===`${bucket}.${base.hostname}`&&url.port===base.port)key=path.slice(1);
  else return null;
  if(!/^videoimport\/[a-f0-9]{64}\/[a-f0-9]{64}\.(?:mp4|webm)$/.test(key)&&
   !/^chatvideo\/[a-zA-Z0-9-]+\/[a-zA-Z0-9-]+\/[0-2]-[a-f0-9]{64}$/.test(key))return null;
  return {key,mimeType};
 }catch{return null;}
}

/** Stream from the fixed R2 SDK endpoint into a bounded, owned temporary file. */
export async function copyR2Video(source:R2VideoSource,signal:AbortSignal){
 signal.throwIfAborted();
 const workspace=await createVideoWorkspace();
 try{
  const object=await getR2Client().send(new GetObjectCommand({Bucket:env.r2Bucket,Key:source.key}),{abortSignal:signal}).catch(error=>{
   signal.throwIfAborted();
   if(error?.$metadata?.httpStatusCode===404||['NoSuchKey','NotFound'].includes(error?.name))throw new ChatFailure('video_unreadable');
   throw error;
  });
  const size=object.ContentLength??0;
  if(!object.Body||size<16||size>CHAT_VIDEO.maxBytes||object.ContentType!==source.mimeType){
   (object.Body as {destroy?:()=>void}|undefined)?.destroy?.();throw new ChatFailure('video_unreadable');
  }
  const path=join(workspace.directory,source.mimeType==='video/webm'?'source.webm':source.mimeType==='video/quicktime'?'source.mov':'source.mp4');
  let bytes=0;
  const bound=new Transform({transform(chunk:Buffer,_encoding,callback){
   bytes+=chunk.length;callback(bytes>size||bytes>CHAT_VIDEO.maxBytes?new ChatFailure('video_unreadable'):null,chunk);
  }});
  await pipeline(object.Body as Readable,bound,createWriteStream(path,{flags:'wx'}),{signal});
  if(bytes!==size||(await stat(path)).size!==size)throw new ChatFailure('video_unreadable');
  return {path,cleanup:()=>cleanupWorkspace(workspace)};
 }catch(error){await cleanupWorkspace(workspace);signal.throwIfAborted();throw error;}
}
