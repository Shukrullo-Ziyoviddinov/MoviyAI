import type {PipelineStage} from 'mongoose';
import {createHash} from 'node:crypto';
import {AIUsageRecord} from '../ai/models/ai-usage.model.js';
import {CatalogSaveJob} from '../ai/catalog/models/catalog-job.model.js';
import {Movie} from '../models/Movie.js';

export const usageMovieKey=(title:string,year:number|null)=>createHash('sha256').update(title.normalize('NFKC').toLowerCase().trim()+'|'+(year??'')).digest('hex');
export function usageFacetPipeline():PipelineStage[]{
 const totals={calls:{$sum:1},inputTokens:{$sum:'$record.inputTokens'},outputTokens:{$sum:'$record.outputTokens'},
  cachedTokens:{$sum:'$record.cachedTokens'},reasoningTokens:{$sum:'$record.reasoningTokens'},audioSeconds:{$sum:'$record.audioSeconds'},
  estimatedUsd:{$sum:'$record.estimatedUsd'},unreportedCalls:{$sum:{$cond:[{$eq:[{$ifNull:['$record.estimatedUsd',null]},null]},1,0]}},
  firstAt:{$min:'$createdAt'},lastAt:{$max:'$createdAt'}};
 return [{$facet:{totals:[{$group:{_id:null,...totals}}],
  stages:[{$group:{_id:'$record.stage',...totals}},{$sort:{estimatedUsd:-1,_id:1}}],
  models:[{$group:{_id:'$record.model',...totals}},{$sort:{estimatedUsd:-1,_id:1}}],
 }}];
}
/** Start from single-film run summaries, then read each actual call exactly once.
 * Shared recommendation runs are deliberately not charged to every movie. */
export function movieUsagePipeline(keys:string[],id:number):PipelineStage[]{
 return [{$match:{kind:'summary','record.movies.0':{$exists:true},'record.movies.1':{$exists:false},
  $or:[{movieKey:{$in:keys}},{'record.movies.catalogId':id}]}},
  {$lookup:{from:'ai_usage_records',localField:'runId',foreignField:'runId',pipeline:[{$match:{kind:'call'}}],as:'calls'}},
  {$unwind:'$calls'},{$replaceRoot:{newRoot:'$calls'}},...usageFacetPipeline()];
}
export const adminAIUsageRepository={
 async movie(id:number){
  return Movie.findOne({id}).select('id title specs.year catalogIdentity.originalTitle +catalogResearch').lean();
 },
 async linkedKeys(id:number):Promise<string[]>{
  const rows=await CatalogSaveJob.aggregate([{$match:{movieId:id}},{$group:{_id:{title:'$input.movie.title',year:'$input.movie.year'}}}]).option({maxTimeMS:10000});
  return rows.flatMap(row=>typeof row._id?.title==='string'?[usageMovieKey(row._id.title,row._id.year??null)]:[]);
 },
 async aggregate(keys?:string[],id?:number){
  const pipeline=keys&&id!==undefined?movieUsagePipeline(keys,id):[{$match:{kind:'call'}},...usageFacetPipeline()];
  return (await AIUsageRecord.aggregate(pipeline).option({maxTimeMS:15000}))[0]??{};
 },
};
