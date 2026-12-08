// Read-only operator report. No API requests, catalog changes or media writes.
import 'dotenv/config';
import mongoose from 'mongoose';
import {AIUsageRecord} from '../dist/ai/models/ai-usage.model.js';
const days=Number(process.argv.find(value=>value.startsWith('--days='))?.split('=')[1]??7);
if(!Number.isInteger(days)||days<1||days>90)throw Error('Use --days=1..90');
try{
 await mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
 const since=new Date(Date.now()-days*86400000);
 const groups=await AIUsageRecord.aggregate([
  {$match:{kind:'call',createdAt:{$gte:since}}},
  {$lookup:{from:'ai_usage_records',localField:'runId',foreignField:'_id',as:'summary'}},
  {$unwind:{path:'$summary',preserveNullAndEmptyArrays:true}},
  {$group:{_id:{$cond:[{$ifNull:['$summary._id',false]},'$summary.movieKey','$movieKey']},
   movie:{$last:'$summary.record.movies'},runIds:{$addToSet:'$runId'},calls:{$sum:1},
   inputTokens:{$sum:'$record.inputTokens'},outputTokens:{$sum:'$record.outputTokens'},estimatedUsd:{$sum:'$record.estimatedUsd'},
   incompleteCalls:{$sum:{$cond:[{$eq:['$record.estimatedUsd',null]},1,0]}}}},
  {$sort:{estimatedUsd:-1}},{$limit:100},
 ]).option({maxTimeMS:10000});
 console.table(groups.map(row=>({movie:row.movie?.length===1?`${row.movie[0].title} (${row.movie[0].year??'?'})`:'Shared / unidentified request',
  runs:row.runIds.length,calls:row.calls,inputTokens:row.inputTokens,outputTokens:row.outputTokens,estimatedUsd:row.estimatedUsd.toFixed(6),incompleteCalls:row.incompleteCalls})));
 console.log('Standard list-price estimates, not invoices. Shared multi-film requests are not charged to each film separately. Unidentified/unscoped calls are included in the shared group. Missing usage after disconnects requires reconciliation in OpenAI Usage.');
}catch{console.error('AI_USAGE_REPORT_FAILED');process.exitCode=1;}
finally{await mongoose.disconnect();}
