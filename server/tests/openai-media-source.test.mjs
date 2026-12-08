import {test} from 'node:test';import assert from 'node:assert/strict';
import {prepareOpenAIVideo,prepareLocalOpenAIVideo} from '../dist/ai/transport/openai-media-source.js';
const frames=[{inlineData:{mimeType:'image/jpeg',data:'test'}}];
const part={fileData:{mimeType:'video/mp4',fileUri:'https://r2.example/owned'},videoMetadata:{endOffset:'30s'}};
test('frame and speech sampling use actual clip duration, capped by the requested window',async()=>{
 for(const [duration,window,expected] of [[8,180,8],[40,20,20]]){
  const sampled=[];
  const deps={inspect:async()=>({duration}),frames:async(_path,seconds)=>{sampled.push(seconds);return frames;},
   transcribe:async(_path,seconds)=>{sampled.push(seconds);return 'Dialogue';}};
  const result=await prepareLocalOpenAIVideo('owned.mp4',window,AbortSignal.timeout(1000),deps);
  assert.deepEqual(sampled,[expected,expected]);assert.match(result[0].text,new RegExp(`duration: ${expected} seconds`));
 }
 let decoded=false;
 await assert.rejects(()=>prepareLocalOpenAIVideo('owned.mp4',180,AbortSignal.timeout(1000),{
  inspect:async()=>({duration:181}),frames:async()=>{decoded=true;return frames;},transcribe:async()=>'',
 }),e=>e.failureCode==='video_unreadable');assert.equal(decoded,false);
});
function harness(kind='r2',fail=false){
 const events=[];const local={path:'local-owned-file',cleanup:async()=>events.push('cleanup')};
 return {events,deps:{resolveR2:()=>kind==='r2'?{key:'owned',mimeType:'video/mp4'}:null,
  copyR2:async()=>{events.push('r2-read');return local;},copyTelegram:async()=>kind==='telegram'?local:null,
  prepareLocal:async(_path,seconds,signal)=>{events.push('prepare');assert.equal(seconds,30);signal.throwIfAborted();if(fail)throw Error('decode-failed');return frames;},
  acquire:async(signal)=>{signal.throwIfAborted();events.push('acquire');return ()=>events.push('release');},
  download:async()=>{events.push('download');throw Error('Unexpected external fetch');},workspace:async()=>{throw Error('Unexpected workspace');},processor:{prepare:async()=>{throw Error('Unexpected processor');}},
 }};
}
test('private R2 and Telegram preparation clean temporary files and release slots, even on failure',async()=>{
 for(const kind of ['r2','telegram'])for(const fail of [false,true]){
  const h=harness(kind,fail);
  if(fail)await assert.rejects(()=>prepareOpenAIVideo(part,AbortSignal.timeout(1000),h.deps),/decode-failed/);
  else assert.deepEqual(await prepareOpenAIVideo(part,AbortSignal.timeout(1000),h.deps),frames);
  assert.deepEqual(h.events.slice(-2),['cleanup','release']);
  if(kind==='telegram')assert.ok(!h.events.includes('r2-read'));
 }
});
test('unknown external URLs never reach a downloader or FFmpeg; aborted preparations do no work',async()=>{
 const h=harness('external');
 await assert.rejects(()=>prepareOpenAIVideo({...part,fileData:{...part.fileData,fileUri:'http://127.0.0.1/private'}},AbortSignal.timeout(1000),h.deps),e=>e.failureCode==='video_unreadable');
 assert.deepEqual(h.events,['acquire','release']);
 const stopped=harness(),controller=new AbortController();controller.abort();
 await assert.rejects(()=>prepareOpenAIVideo(part,controller.signal,stopped.deps));assert.deepEqual(stopped.events,[]);
});
