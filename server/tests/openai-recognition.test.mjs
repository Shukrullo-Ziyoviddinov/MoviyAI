import {test} from 'node:test';import assert from 'node:assert/strict';
import {recognizeOpenAIFrames,OPENAI_RECOGNITION_MODEL} from '../dist/ai/recognition/openai-recognition.js';
const frames=[{data:Buffer.from('local-test-frame'),mimeType:'image/jpeg',seconds:1}];
const result={title:'Test Film',year:2020,confidence:'low',sceneEvidence:['An observed scene'],alternatives:[]};
function harness(body={status:'completed',model:OPENAI_RECOGNITION_MODEL,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]}){
 let request;return {get request(){return request},deps:{apiKey:'test-secret',fetch:async(url,options)=>{request={url,...JSON.parse(options.body)};return new Response(JSON.stringify(body),{status:200});}}};
}
test('frame trial never enables search or server storage implicitly',async()=>{
 const h=harness();const response=await recognizeOpenAIFrames(frames,{},h.deps);
 assert.equal(response.result.title,'Test Film');assert.equal(h.request.store,false);assert.equal(h.request.tools,undefined);
 assert.equal(h.request.input[0].content.filter(item=>item.type==='input_image').length,1);
 assert.doesNotMatch(JSON.stringify(h.request),/test-secret/);
 const web=harness();await recognizeOpenAIFrames(frames,{web:true},web.deps);assert.equal(web.request.max_tool_calls,1);assert.equal(web.request.tools[0].type,'web_search');
});
test('missing credentials, invalid input and incomplete replies never produce movie identities',async()=>{
 await assert.rejects(()=>recognizeOpenAIFrames(frames,{}, {fetch:()=>{throw Error('Unexpected request')}}),/KEY_MISSING/);
 await assert.rejects(()=>recognizeOpenAIFrames(Array(13).fill(frames[0]),{},harness().deps),/INVALID_FRAMES/);
 await assert.rejects(()=>recognizeOpenAIFrames(frames,{},harness({status:'incomplete'}).deps),/INCOMPLETE/);
 await assert.rejects(()=>recognizeOpenAIFrames(frames,{},harness({status:'completed',output:[]}).deps),/INVALID_RESPONSE/);
 const deps={apiKey:'secret',fetch:async()=>new Response('sensitive-provider-body',{status:429})};
 await assert.rejects(()=>recognizeOpenAIFrames(frames,{},deps),error=>error.status===429&&!error.message.includes('sensitive'));
});
