// Opt-in diagnostic: no catalogue, conversation, R2 or Shorts writes.
import 'dotenv/config';
import {setServers} from 'node:dns';
import {mkdir,writeFile,readFile,lstat} from 'node:fs/promises';
import {resolve,relative,dirname} from 'node:path';
import {OpenAIProvider} from '../dist/ai/services/openai-provider.js';
import {prepareLocalOpenAIVideo} from '../dist/ai/transport/openai-media-source.js';
import {AI_CONFIG} from '../dist/ai/config/ai.config.js';
import {videoDownloader} from '../dist/ai/video-import/services/video-downloader.service.js';
import {searchWeb,searchImages} from '../dist/ai/services/serper.service.js';
import {videoSearchPlan} from '../dist/ai/utils/video-recognition-policy.js';
import {videoProcessor} from '../dist/ai/video-import/services/video-processor.service.js';
import {extractLocalRecognitionFrames} from '../dist/ai/services/video-review-frames.service.js';
setServers(['1.1.1.1','8.8.8.8']);
const url=process.argv[2];if(!url)throw Error('Video URL required');
const localArg=process.argv.find(value=>value.startsWith('--local-video='))?.slice('--local-video='.length);
const maxCalls=Number(process.argv.find(value=>value.startsWith('--max-model-calls='))?.slice('--max-model-calls='.length)??6);
if(!Number.isInteger(maxCalls)||maxCalls<1||maxCalls>6)throw Error('INVALID_CALL_LIMIT');
let invoked=0;
const trialModel=process.argv.find(value=>value.startsWith('--model='))?.slice('--model='.length);
if(trialModel){
 if(!['gpt-6.2-sol'].includes(trialModel))throw Error('INVALID_TRIAL_MODEL');
 // Process-local override only; never edits the production configuration or environment.
 AI_CONFIG.models.video=trialModel;
}
// Optional regression replay: use a captured observation without revealing an expected title.
const replayArg=process.argv.find(value=>value.startsWith('--replay-observations='));
const replay=replayArg?JSON.parse(await readFile(replayArg.slice('--replay-observations='.length),'utf8')):null;
let replayed=false;
const report={calls:[],searches:[],started:new Date().toISOString(),model:AI_CONFIG.models.video};
let localVideo;
globalThis.__diagnosticAi=(options)=>{
 const instance=new OpenAIProvider(options,{fetch:globalThis.fetch,prepareVideo:async(_part,signal)=>prepareLocalOpenAIVideo(localVideo.filePath,localVideo.metadata.durationSeconds,signal)}),original=instance.models.generateContent.bind(instance.models);
 instance.models.generateContent=async function(request){
 if(replay&&!replayed&&request.config?.responseJsonSchema?.properties?.moments){
  const result=replay.calls.find(call=>Array.isArray(call.result?.moments))?.result;
  if(!result)throw Error('REPLAY_OBSERVATIONS_MISSING');
  replayed=true;report.replayedObservations=true;report.calls.push({elapsedMs:0,result});
  console.log(JSON.stringify({stage:'replayed-observations',result}));return {text:JSON.stringify(result)};
 }
 if(invoked++>=maxCalls){report.limitReached=true;throw Error('DIAGNOSTIC_CALL_LIMIT');}
 const start=Date.now();let response;
 try{response=await original(request);}catch(error){
  let detail='';try{detail=JSON.parse(error.message)?.error?.message??'';}catch{/* No raw provider payloads. */}
  if(detail)console.log(JSON.stringify({stage:'provider-error',status:error.status,detail:detail.replace(/https?:\/\/[^\s"']+/g,'[url]').slice(0,1500)}));
  throw error;
 }
 let result;try{result=JSON.parse(response.text);}catch{result={invalidJson:true};}
 report.calls.push({model:request.model,elapsedMs:Date.now()-start,usage:response.usageMetadata,result});
 console.log(JSON.stringify({stage:'model',...report.calls.at(-1)}));
 if(process.argv.includes('--exercise-frame-review')&&result.visualFit&&!request.contents[0].parts.some(part=>part.inlineData)){
  report.exercisedFrameReview=true;
  return {text:JSON.stringify({...result,matched:false,visualFit:'uncertain',evidence:[]})};
 }
 if(process.argv.includes('--observe-only')&&Array.isArray(result.moments)){
  report.plan=videoSearchPlan(result,report.metadata.durationSeconds);
  console.log(JSON.stringify({stage:'search-plan',plan:report.plan}));
  throw Error('DIAGNOSTIC_OBSERVATION_CAPTURED');
 }
 // Let production validation and its bounded recovery run before recording success.
 return response;
 };return instance;
};
const moduleUrl=new URL('../dist/ai/services/image-movie.service.js',import.meta.url);
globalThis.__diagnosticBrief=async movie=>({text:'',movie});
const source=(await readFile(moduleUrl,'utf8')).replace(/from\s+(['"])([^'"]+)\1/g,(_,quote,spec)=>`from ${quote}${spec.startsWith('.')?new URL(spec,moduleUrl).href:import.meta.resolve(spec)}${quote}`).replace('new OpenAIProvider(', 'globalThis.__diagnosticAi(').replaceAll('await briefMovieResponse(', 'await globalThis.__diagnosticBrief(');
const {createImageMovieSearch}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

try{
 const run=async video=>{
  report.metadata=video.metadata;console.log(JSON.stringify({stage:'downloaded',metadata:video.metadata}));
  localVideo=video;
  const deadline=AbortSignal.timeout(180000);
  const find=createImageMovieSearch({...(replay?{reviewFrames:async(_uri,_mime,_seconds,signal)=>extractLocalRecognitionFrames(video.filePath,video.metadata.durationSeconds,signal)}:{}),searchWeb:async(query,options)=>{const entry={query};const useReplay=replay&&process.argv.includes('--replay-first-search')&&!report.searches.length;report.searches.push(entry);const response=useReplay?{organic:replay.searches[0].organic,credits:0}:await searchWeb(query,options);if(useReplay)entry.replayed=true;entry.organic=response.organic;entry.credits=response.credits;console.log(JSON.stringify({stage:useReplay?'replayed-search':'search',query,credits:response.credits,titles:response.organic?.map(x=>x.title)}));return response;},searchImages});
  const result=await find('Ushbu videodagi kinoni toping.',[{mimeType:video.metadata.mimeType,fileUri:video.source.canonicalUrl,durationSeconds:video.metadata.durationSeconds}],undefined,deadline,'brief');
  report.result=result.movie;report.outcome='identity_validated';
 };
 if(localArg){
  const path=resolve(localArg),inside=relative(resolve('.qa-lens'),path);
  if(inside.startsWith('..')||resolve('.qa-lens')===path||(await lstat(path)).isSymbolicLink()||!(await lstat(path)).isFile())throw Error('INVALID_LOCAL_TRIAL_VIDEO');
  const info=await videoProcessor.inspect(path,dirname(path),AbortSignal.timeout(20000));
  await run({filePath:path,source:{canonicalUrl:url},metadata:{durationSeconds:info.duration,sizeBytes:info.size,width:info.width,height:info.height,mimeType:info.webm?'video/webm':'video/mp4',hasAudio:info.audio}});
 }else await videoDownloader.withVideo(url,run);
}catch(error){report.failure={name:error.name,code:error.code??error.failureCode??null,status:error.status??null};}
finally{delete globalThis.__diagnosticAi;delete globalThis.__diagnosticBrief;report.finished=new Date().toISOString();report.reportedCredits=report.searches.reduce((sum,item)=>sum+(item.credits??0),0);await mkdir('.qa-lens',{recursive:true});await writeFile('.qa-lens/recognition-case-latest.json',JSON.stringify(report,null,2));console.log(JSON.stringify({stage:'finished',outcome:report.outcome,title:report.result?.title,year:report.result?.year,reportedCredits:report.reportedCredits,failure:report.failure}));}
