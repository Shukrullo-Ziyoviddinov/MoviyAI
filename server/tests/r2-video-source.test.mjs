import {test} from 'node:test';
import assert from 'node:assert/strict';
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
