import {findMovieFromImages} from './image-movie.service.js';
import {CHAT_VIDEO} from '../config/chat-video.config.js';
import type {ChatImageUrl} from '../types/movie-search.types.js';
import type {ChatProgress} from '../types/chat-progress.types.js';
import {validateVideoUrl} from '../video-import/services/video-url.service.js';
import {enqueueShort} from '../../shorts/shorts-enqueue.js';
export function findMovieFromVideo(text:string,videos:ChatImageUrl[],onDelta?:(text:string)=>void,onProgress?:ChatProgress){
 if(videos.length!==1||!videos[0].mimeType.startsWith('video/'))throw Error('INVALID_CHAT_VIDEO');
 const video=videos[0];
 if(video.analysisSeconds!==undefined){
  const source=validateVideoUrl(video.fileUri);
  if(source.platform!=='youtube'||source.needsResolution||!Number.isFinite(video.analysisSeconds)||video.analysisSeconds<=0||video.analysisSeconds>CHAT_VIDEO.maxSeconds)throw Error('INVALID_CHAT_VIDEO');
 }else if(!Number.isFinite(video.durationSeconds)||!video.durationSeconds||video.durationSeconds<=0||video.durationSeconds>CHAT_VIDEO.maxSeconds)throw Error('INVALID_CHAT_VIDEO');
 const pending=findMovieFromImages(text,videos,onDelta,undefined,undefined,onProgress);
 // Keep synchronous validation. Only persist a small job here; media processing
 // runs separately and never turns a successful recognition into a chat error.
 if(typeof pending.then!=='function')return pending;
 return pending.then(async result=>{
   if(result.movie)try{await enqueueShort(video,result.movie);}catch{console.warn('[SHORTS]',{event:'enqueue-failed'});}
   return result;
 });
}
