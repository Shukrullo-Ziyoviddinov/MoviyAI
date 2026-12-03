import type { ClientSession } from 'mongoose';
import { Short, ShortsJob } from './shorts.model.js';
import { resolveShortMovie } from './shorts-movie.js';
import { Movie } from '../models/Movie.js';
import type { MovieSearchResult } from '../ai/types/movie-search.types.js';
import {ChatTurn} from '../ai/models/conversation.model.js';
import {removeShort} from './shorts-storage.js';

export type ShortsCorrectionRef={jobId:string;revision:string};
type Job={_id:string;shortId?:string|null;processingHash?:string|null;reservedVideoKey?:string|null};
async function target(job:Job,session:ClientSession){
 const options=[...(job.shortId?[{_id:job.shortId}]:[]),...(job.processingHash?[{fileHash:job.processingHash}]:[]),...(job.reservedVideoKey?[{videoKey:job.reservedVideoKey}]:[])];
 return options.length?Short.findOne({$or:options,manual:{$ne:true}}).session(session).lean():null;
}
async function transaction<T>(work:(session:ClientSession)=>Promise<T>){
 const session=await ShortsJob.db.startSession();
 try{return await session.withTransaction(()=>work(session));}finally{await session.endSession();}
}

/** Touch the job in the same transaction as publication: rejection wins races. */
export async function withShortPublication<T>(own:{_id:string;token:string},work:(session:ClientSession)=>Promise<T>){
 return transaction(async session=>{
  const fence=await ShortsJob.updateOne({...own,status:'processing',leaseUntil:{$gt:new Date()},correctionHold:{$ne:true}},{$inc:{publicationFence:1}},{session});
  if(!fence.matchedCount)throw Error('SHORTS_CORRECTION_SUPERSEDED');
  return work(session);
 });
}

export async function beginShortCorrection(jobId:string,revision:string):Promise<ShortsCorrectionRef|null>{
 return transaction(async session=>{
  const job=await ShortsJob.findById(jobId).session(session).lean();
  if(!job||job.manual)return null;
  if(job.correctionRevision===revision)return {jobId,revision};
  const short=await target(job,session),token=jobId+':'+revision;
  await ShortsJob.updateOne({_id:jobId},{$set:{correctionRevision:revision,correctionState:'analyzing',correctionHold:true,
   correctionExpiresAt:new Date(Date.now()+15*60_000),correctionNextAt:new Date(0),correctionMovie:null,correctionSource:null,
   ...(short?{shortId:short._id}:{}),token:'',leaseUntil:new Date(0)}},{session});
  if(short&&short.status!=='deleted')await Short.updateOne({_id:short._id,status:{$ne:'deleted'}},{$set:{status:'review',correctionToken:token}},{session});
  else if(short?.recognitionRejected)await Short.updateOne({_id:short._id,status:'deleted',recognitionRejected:true},{$set:{correctionToken:token}},{session});
  return {jobId,revision};
 });
}

export async function finishShortCorrection(ref:ShortsCorrectionRef,movie?:MovieSearchResult){
 await ShortsJob.updateOne({_id:ref.jobId,correctionRevision:ref.revision,correctionState:'analyzing'},{$set:movie?
  {correctionState:'verified',correctionMovie:movie,correctionNextAt:new Date(0)}:{correctionState:'remove',correctionNextAt:new Date(0)}});
}

async function flushCorrectionOutbox(filter:Record<string,unknown>={}){
 const turns=await ChatTurn.find({...filter,shortsCorrectionPending:true,$or:[{status:'completed'},{status:'failed',failureCode:{$in:['identity_unconfirmed','insufficient_evidence']}}]}).limit(10).lean();
 for(const turn of turns){
  if(!turn.shortsCorrection){await ChatTurn.updateOne({_id:turn._id},{$set:{shortsCorrectionPending:false}});continue;}
  if(turn.status!=='completed'&&!['identity_unconfirmed','insufficient_evidence'].includes(turn.failureCode??''))continue;
  await finishShortCorrection(turn.shortsCorrection as ShortsCorrectionRef,turn.status==='completed'?turn.movie as MovieSearchResult:undefined);
  await ChatTurn.updateOne({_id:turn._id},{$set:{shortsCorrectionPending:false}});
 }
 return turns.length;
}
/** Transfer correction intent before deleting any conversation turn or media. */
export async function preserveConversationShortCorrections(userId:string,conversationId:string){
 while(await flushCorrectionOutbox({userId,conversationId})===10){ /* Drain every completed intent, not just the first page. */ }
}

/** Runs under the existing Shorts writer lease. No movie catalogue is deleted. */
export async function drainShortCorrections(){
 await flushCorrectionOutbox();
 await ShortsJob.updateMany({correctionState:'analyzing',correctionExpiresAt:{$lte:new Date()}},{$set:{correctionState:'remove',correctionNextAt:new Date(0)}});
 const rows=await ShortsJob.find({correctionState:{$in:['verified','remove']},correctionNextAt:{$lte:new Date()}}).limit(5).lean();
 for(const row of rows){
  try {
  const movie=row.correctionMovie as MovieSearchResult|undefined;
  const movieId=row.correctionState==='verified'&&movie?await resolveShortMovie(movie):null;
  if(row.correctionState==='verified'&&!movieId){await ShortsJob.updateOne({_id:row._id,correctionRevision:row.correctionRevision},{$set:{correctionNextAt:new Date(Date.now()+30000)}});continue;} // Durable wait for catalogue ID.
  const catalogue=movieId?await Movie.findOne({id:movieId}).select('title description').lean():null;
  if(movieId&&!catalogue)continue;
  const event=await transaction(async session=>{
   const job=await ShortsJob.findOne({_id:row._id,correctionRevision:row.correctionRevision,correctionState:row.correctionState}).session(session).lean();
   if(!job)return; // A newer rejection superseded this work.
   const short=await target(job,session),token=job._id+':'+job.correctionRevision;
   if(job.correctionState==='remove'){
    if(short?.status==='review'&&short.correctionToken===token)await Short.updateOne({_id:short._id,correctionToken:token,status:'review'},{$set:{status:'deleted',recognitionRejected:true,deletedAt:new Date(),cleanupPending:true,cleanupNextAt:new Date(0)}},{session});
    await ShortsJob.updateOne({_id:job._id,correctionRevision:job.correctionRevision},{$set:{correctionState:'removed',correctionHold:true,status:'failed',error:'RECOGNITION_REJECTED'}},{session});
    return 'correction-removed';
   }else{
    const owned=short?.status==='review'&&short.correctionToken===token;
    const restorable=short?.status==='deleted'&&short.recognitionRejected===true&&short.correctionToken===token;
    // Do not race the R2 cleanup worker: assets are re-uploaded only after deletion finishes.
    if(restorable&&short.cleanupPending)return;
    if(short&&!owned&&!restorable){ // Never resurrect an administrator deletion or overwrite newer review.
     await ShortsJob.updateOne({_id:job._id,correctionRevision:job.correctionRevision},{$set:{correctionState:'removed',status:'failed',correctionHold:true,error:'CORRECTION_TARGET_CHANGED'}},{session});return;
    }
    if(owned)await Short.updateOne({_id:short!._id,correctionToken:token,status:'review'},{$set:{movieId,title:catalogue!.title.uz??movie!.titleUz??movie!.title,
     description:catalogue!.description?.uz?.text??movie!.details?.synopsis.value??'',status:'ready',recognitionRejected:false,correctionToken:'',deletedAt:null}},{session});
    await ShortsJob.updateOne({_id:job._id,correctionRevision:job.correctionRevision},{$set:{movie:movie!,
     ...(job.correctionSource?{source:job.correctionSource}:{}),correctionState:'settled',correctionHold:false,
     status:owned?'completed':'pending',error:'',attempts:0,nextAttemptAt:new Date(0),leaseUntil:new Date(0),sourceRetainUntil:new Date(Date.now()+86400000)}},{session});
    return owned?'correction-applied':'correction-publication-pending';
   }
  });
  if(event)console.info('[SHORTS]',{event,jobId:row._id,revision:row.correctionRevision,movieId});
  }catch{
   await ShortsJob.updateOne({_id:row._id,correctionRevision:row.correctionRevision},{$set:{correctionNextAt:new Date(Date.now()+30000)}});
   console.warn('[SHORTS]',{event:'correction-retry',jobId:row._id});
  }
 }
 // Rejection may have fenced an uploader after it reserved independent keys.
 // The shared writer lease means that uploader has finished before this sweep.
 for(const job of await ShortsJob.find({correctionState:'removed',$or:[{reservedVideoKey:{$type:'string'}},{reservedThumbnailKey:{$type:'string'}}]}).limit(5).lean()){
  for(const key of [job.reservedVideoKey,job.reservedThumbnailKey])if(key&&!await Short.exists({$or:[{videoKey:key},{thumbnailKey:key}]}))await removeShort(key,AbortSignal.timeout(30000));
  await ShortsJob.updateOne({_id:job._id,correctionState:'removed'},{$unset:{reservedVideoKey:'',reservedThumbnailKey:''}});
 }
}
