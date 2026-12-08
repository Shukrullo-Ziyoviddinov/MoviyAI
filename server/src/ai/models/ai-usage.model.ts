import {Schema,model} from 'mongoose';

// No prompts, media URLs, transcripts, secrets or image bytes are stored here.
const schema=new Schema({
 _id:{type:String,required:true},kind:{type:String,required:true},
 scopeId:{type:String,required:true},runId:{type:String,required:true},
 movieKey:{type:String,default:null},record:{type:Schema.Types.Mixed,required:true},
},{timestamps:true,collection:'ai_usage_records',bufferCommands:false});
schema.index({scopeId:1,createdAt:1});
schema.index({movieKey:1,createdAt:1});
schema.index({kind:1,movieKey:1});
schema.index({runId:1,kind:1});
schema.index({'record.movies.catalogId':1,kind:1});
export const AIUsageRecord=model('AIUsageRecord',schema);
