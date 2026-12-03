import { createHash } from 'node:crypto';
import { ChatTurn } from '../models/conversation.model.js';
import { VideoImportJobModel } from '../video-import/models/video-import.model.js';
import { BotUpdate } from '../../bot/models.js';
import type { ShortsSource } from '../../shorts/shorts-source.js';

/** Follow only owner-fenced turns: repeated corrections always use the original media. */
export async function recheckOrigin(userId:string,conversationId:string,requestId:string){
 const seen=new Set<string>();
 const rejectedIdentities:Array<{title:string;year:number|null}>=[];
 for(let depth=0;depth<30;depth++){
  if(seen.has(requestId))throw Error('RECHECK_CYCLE');seen.add(requestId);
  const row=await ChatTurn.findOne({userId,conversationId,requestId,status:'completed'}).select('+videoImportId').lean();
  if(!row||row.mediaDeletedAt)return null;
  if(row.movie?.title)rejectedIdentities.push({title:row.movie.title,year:row.movie.year??null});
  if(!row.recheckOf)return {...row,rejectedIdentities};
  requestId=row.recheckOf;
 }
 throw Error('RECHECK_CHAIN_LIMIT');
}

export async function recheckShortJobId(origin:NonNullable<Awaited<ReturnType<typeof recheckOrigin>>>,userId:string,conversationId:string){
 let source:ShortsSource|undefined;
 let importId=origin.videoImportId;
 if(origin.origin==='telegram'){
  const id=/^telegram-(\d+)$/.exec(origin.requestId)?.[1];
  const bot=id?await BotUpdate.findOne({_id:id,publishedProfileId:userId,conversationId}).select('+videoImportId').lean():null;
  if(!bot)return null;
  importId=bot.videoImportId;
  if(!importId&&bot.media?.mimeType?.startsWith('video/'))source={kind:'telegram',updateId:bot._id};
 }
 if(importId){
  const job=await VideoImportJobModel.findById(importId).lean();
  if(job?.transport==='youtube')source={kind:'youtube',url:job.canonicalUrl};
  else if(job?.r2Key)source={kind:'r2',key:job.r2Key};
 }else if(origin.videos?.[0]?.key)source={kind:'r2',key:origin.videos[0].key};
 return source?createHash('sha256').update(JSON.stringify(source)).digest('hex'):null;
}
