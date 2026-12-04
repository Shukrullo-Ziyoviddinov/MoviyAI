import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGoogleVideoTransport} from '../dist/ai/transport/google-video.transport.js';
import {trustedR2VideoSource} from '../dist/ai/transport/r2-video-source.js';
import {createVideoUploadGate} from '../dist/ai/transport/video-upload-gate.js';
import {readFileSync} from 'node:fs';
import {Readable,Writable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {join} from 'node:path';
import {CHAT_VIDEO} from '../dist/ai/config/chat-video.config.js';
import {ChatFailure} from '../dist/ai/types/chat-progress.types.js';

const key=`videoimport/${'a'.repeat(64)}/${'b'.repeat(64)}.webm`;
const r2=`https://account.r2.example/bucket/${key}?signature=private`;
const google='https://generativelanguage.googleapis.com/v1beta/files/test';
const request=signal=>({model:'unchanged-model',contents:[{role:'user',parts:[
 {fileData:{mimeType:'video/webm',fileUri:r2},videoMetadata:{fps:1,startOffset:'0s',endOffset:'73.15s'}},
 {text:'unchanged user request'}]}],config:{abortSignal:signal,systemInstruction:'unchanged prompt',responseMimeType:'application/json',responseJsonSchema:{type:'object'},maxOutputTokens:4096}});
function harness(options={}){
 const calls=[],events=[],controller=new AbortController();let gets=0;
 const ai={models:{generateContent:async input=>{
  calls.push(input);events.push('generate');
  if(options.generate)return options.generate(input,calls.length);
  if(input.contents[0].parts[0].fileData.fileUri===r2)throw Object.assign(Error('Invalid argument'),{status:400});
  return {text:'{"ok":true}'};
 }},files:{upload:async input=>{events.push('upload');assert.equal(input.config.mimeType,'video/webm');return {name:'files/test'};},
 get:async input=>{events.push('get');gets++;return options.get?options.get(input,gets,controller):{state:'ACTIVE',uri:google};},
 delete:async input=>{events.push('delete');assert.equal(input.name,'files/test');assert.equal(input.config.abortSignal.aborted,false);if(options.delete)await options.delete();}}};
 const deps={resolve:(uri,mime)=>trustedR2VideoSource(uri,mime,'https://account.r2.example','bucket'),
 copy:async(source,signal)=>{events.push('copy');assert.equal(source.key,key);signal.throwIfAborted();return{path:'owned/source.webm',cleanup:async()=>{events.push('local-cleanup');if(options.localCleanupError)throw Error('File temporarily busy');}};},
 acquire:createVideoUploadGate(2),wait:async(_ms,signal)=>{events.push('wait');signal.throwIfAborted();}};
 return {calls,events,controller,transport:createGoogleVideoTransport(ai,controller.signal,deps)};
}
test('valid R2 requests pass through without upload, and all model fields are unchanged',async()=>{
 const h=harness({generate:async()=>({text:'ok'})}),input=request(h.controller.signal);
 await h.transport.generate(input);await h.transport.dispose();
 assert.equal(h.calls[0],input);assert.deepEqual(h.events,['generate']);
});
test('HTTP 400 switches only fileUri once and reuses the upload across all model calls',async()=>{
 const h=harness(),input=request(h.controller.signal);const original=JSON.stringify(input);
 await h.transport.generate(input);await h.transport.generate(input);await h.transport.dispose();
 assert.equal(JSON.stringify(input),original);assert.equal(h.calls.length,3);
 for(const actual of h.calls.slice(1)){
  assert.equal(actual.model,input.model);assert.equal(actual.config,input.config);
  assert.deepEqual(actual.contents,[{...input.contents[0],parts:[{...input.contents[0].parts[0],fileData:{mimeType:'video/webm',fileUri:google}},input.contents[0].parts[1]]}]);
 }
 for(const event of ['copy','upload','local-cleanup','delete'])assert.equal(h.events.filter(x=>x===event).length,1,event);
});
test('503 and other non-400 errors do not activate the fallback',async()=>{
 for(const status of [403,429,500,503]){
  const h=harness({generate:async()=>{throw Object.assign(Error('Provider failure'),{status});}});
  await assert.rejects(()=>h.transport.generate(request(h.controller.signal)),e=>e.status===status);
  await h.transport.dispose();assert.deepEqual(h.events,['generate']);
 }
});
test('images and external/YouTube URLs never enter the R2 fallback',async()=>{
 for(const part of [{fileData:{mimeType:'image/jpeg',fileUri:r2}},
  {fileData:{mimeType:'video/mp4',fileUri:'https://www.youtube.com/watch?v=abcdefghijk'}},
  {fileData:{mimeType:'video/webm',fileUri:'https://external.example/private'}}]){
  const h=harness({generate:async()=>{throw Object.assign(Error('Bad'),{status:400});}});
  const input=request(h.controller.signal);input.contents[0].parts[0]=part;
  await assert.rejects(()=>h.transport.generate(input),e=>e.status===400);await h.transport.dispose();
  assert.deepEqual(h.events,['generate']);
 }
});
test('processing polls and transient polling failures reuse the known file handle',async()=>{
 const h=harness({get:async(_input,count)=>{
  if(count===1)throw Object.assign(Error('Unavailable'),{status:503});
  if(count===2)return{state:'PROCESSING'};return{state:'ACTIVE',uri:google};
 }}),input=request(h.controller.signal);
 await assert.rejects(()=>h.transport.generate(input),e=>e.status===503);
 await h.transport.generate(input);await h.transport.dispose();
 assert.equal(h.events.filter(x=>x==='upload').length,1);assert.equal(h.events.filter(x=>x==='copy').length,1);
 assert.equal(h.events.filter(x=>x==='get').length,3);
});
test('a generation retry after Files activation keeps the same upload',async()=>{
 const h=harness({generate:async(input,count)=>{
  if(count===1)throw Object.assign(Error('Bad R2'),{status:400});
  if(count===2)throw Object.assign(Error('Overloaded'),{status:503});
  assert.equal(input.contents[0].parts[0].fileData.fileUri,google);return{text:'ok'};
 }}),input=request(h.controller.signal);
 await assert.rejects(()=>h.transport.generate(input),e=>e.status===503);
 await h.transport.generate(input);await h.transport.dispose();
 assert.equal(h.events.filter(x=>x==='upload').length,1);assert.equal(h.events.filter(x=>x==='get').length,1);
});
test('a second HTTP 400 is not an infinite re-upload loop',async()=>{
 const h=harness({generate:async()=>{throw Object.assign(Error('Bad'),{status:400});}}),input=request(h.controller.signal);
 await assert.rejects(()=>h.transport.generate(input),e=>e.status===400);
 await assert.rejects(()=>h.transport.generate(input),e=>e.status===400);await h.transport.dispose();
 assert.equal(h.events.filter(x=>x==='upload').length,1);assert.equal(h.calls.length,3);
});
test('stop interrupts processing and still cleans the file using an independent cleanup signal',async()=>{
 const h=harness({get:async(_input,_count,controller)=>{controller.abort(new DOMException('Stopped','AbortError'));throw controller.signal.reason;}});
 await assert.rejects(()=>h.transport.generate(request(h.controller.signal)),e=>e.name==='AbortError');
 await h.transport.dispose();await h.transport.dispose();
 assert.equal(h.events.filter(x=>x==='delete').length,1);assert.ok(h.events.includes('local-cleanup'));
});
test('an exhausted deadline prevents fallback work and preserves its timeout reason',async()=>{
 const h=harness({generate:async()=>{
  h.controller.abort(new DOMException('Deadline reached','TimeoutError'));
  throw Object.assign(Error('Bad R2'),{status:400});
 }});
 await assert.rejects(()=>h.transport.generate(request(h.controller.signal)),e=>e.name==='TimeoutError');
 await h.transport.dispose();assert.deepEqual(h.events,['generate']);
});
test('failed Google processing is reported as unreadable and its temporary file is deleted',async()=>{
 const h=harness({get:async()=>({state:'FAILED'})});
 await assert.rejects(()=>h.transport.generate(request(h.controller.signal)),e=>e.failureCode==='video_unreadable');
 await h.transport.dispose();assert.ok(h.events.includes('delete'));
});
test('deletion failure is bounded and cannot turn a good recognition into a chat error',async()=>{
 const h=harness({delete:async()=>{throw Object.assign(Error('Unavailable'),{status:503});}});
 await h.transport.generate(request(h.controller.signal));await h.transport.dispose();
 assert.equal(h.events.filter(x=>x==='delete').length,2);
});
test('a local deletion error cannot discard a successful transport or leak its upload slot',async()=>{
 const h=harness({localCleanupError:true});
 assert.equal((await h.transport.generate(request(h.controller.signal))).text,'{"ok":true}');
 await h.transport.dispose();assert.ok(h.events.includes('delete'));
});
test('only generated video keys from our configured path-style/virtual-host R2 bucket are accepted',()=>{
 const resolve=(uri,mime='video/webm')=>trustedR2VideoSource(uri,mime,'https://account.r2.example','bucket');
 assert.equal(resolve(r2).key,key);assert.equal(resolve(`https://bucket.account.r2.example/${key}`).key,key);
 for(const url of [`https://evil.example/${key}`,`http://account.r2.example/bucket/${key}`,
  `https://account.r2.example/other/${key}`,`https://account.r2.example/bucket/movieimg/poster.jpg`,
  `https://user:pass@account.r2.example/bucket/${key}`,`https://account.r2.example/bucket/../private`])assert.equal(resolve(url),null);
 assert.equal(resolve(r2,'image/jpeg'),null);
});
test('the upload gate bounds active transfers, releases FIFO and removes stopped waiters',async()=>{
 const gate=createVideoUploadGate(1),a=new AbortController(),b=new AbortController(),c=new AbortController();
 const release=await gate(a.signal);let entered=false;
 const stopped=gate(b.signal);const next=gate(c.signal).then(unlock=>{entered=true;return unlock;});
 b.abort(new DOMException('Stopped','AbortError'));await assert.rejects(stopped,e=>e.name==='AbortError');
 assert.equal(entered,false);release();const unlock=await next;assert.equal(entered,true);unlock();unlock();
 (await gate(a.signal))();
});

function readerHarness({size=32,body=Buffer.alloc(32),mimeType='video/webm',error,cleanupFailures=0}={}){
 const events=[];let written=0;
 const dependencies={CHAT_VIDEO,ChatFailure,Readable,Transform,pipeline,join,
  env:{r2Bucket:'bucket'},GetObjectCommand:class{constructor(input){assert.equal(input.Bucket,'bucket');assert.equal(input.Key,key);}},
  getR2Client:()=>({send:async()=>{if(error)throw error;return{ContentLength:size,ContentType:mimeType,Body:Readable.from([body])};}}),
  createVideoWorkspace:async()=>({directory:'owned-workspace',cleanup:async()=>{events.push('cleanup');if(cleanupFailures-->0)throw Error('File temporarily busy');}}),
  createWriteStream:()=>new Writable({write(chunk,_encoding,callback){written+=chunk.length;callback();}}),stat:async()=>({size:written}),
 };
 const source=readFileSync(new URL('../dist/ai/transport/r2-video-source.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace(/\bexport /g,'');
 const copy=new Function(...Object.keys(dependencies),source+'\nreturn copyR2Video;')(...Object.values(dependencies));
 return{copy,events,written:()=>written};
}
test('R2 fallback streams the bounded original bytes and leaves its source untouched',async()=>{
 const h=readerHarness(),result=await h.copy({key,mimeType:'video/webm'},AbortSignal.timeout(1000));
 assert.equal(h.written(),32);assert.equal(result.path,join('owned-workspace','source.webm'));
 assert.deepEqual(h.events,[]);await result.cleanup();assert.deepEqual(h.events,['cleanup']);
});
test('oversized, truncated, wrong-type and missing R2 objects are rejected and local files cleaned',async()=>{
 for(const options of [{size:CHAT_VIDEO.maxBytes+1},{size:32,body:Buffer.alloc(16)},
  {size:16,body:Buffer.alloc(32)},{mimeType:'image/jpeg'},
  {error:Object.assign(Error('Missing'),{$metadata:{httpStatusCode:404}})}]){
  const h=readerHarness(options);
  await assert.rejects(()=>h.copy({key,mimeType:'video/webm'},AbortSignal.timeout(1000)),e=>e.failureCode==='video_unreadable');
  assert.deepEqual(h.events,['cleanup']);
 }
});
test('local cleanup retries transient errors and cannot mask the original unreadable-source error',async()=>{
 const transient=readerHarness({cleanupFailures:1});
 const file=await transient.copy({key,mimeType:'video/webm'},AbortSignal.timeout(1000));
 await file.cleanup();assert.deepEqual(transient.events,['cleanup','cleanup']);
 const broken=readerHarness({size:32,body:Buffer.alloc(16),cleanupFailures:2});
 await assert.rejects(()=>broken.copy({key,mimeType:'video/webm'},AbortSignal.timeout(1000)),e=>e.failureCode==='video_unreadable');
 assert.deepEqual(broken.events,['cleanup','cleanup']);
});
