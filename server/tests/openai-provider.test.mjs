import {test} from 'node:test';import assert from 'node:assert/strict';
import {OpenAIProvider,openAISchema,restoreOptionalFields} from '../dist/ai/services/openai-provider.js';
import {withAIUsage} from '../dist/ai/utils/ai-usage.js';
const frame={inlineData:{mimeType:'image/jpeg',data:'dGVzdA=='}};
const input={model:'gpt-6.2-sol',contents:[{role:'user',parts:[{text:'Find movie'},frame]}],config:{abortSignal:AbortSignal.timeout(2000)}};
const payload=text=>({status:'completed',output:[{content:[{type:'output_text',text}]}],usage:{input_tokens:10,output_tokens:3,total_tokens:13}});
test('provider preserves prompts, image inputs, usage and original conversation roles',async()=>{
 let sent;const ai=new OpenAIProvider({apiKey:'private-key'},{fetch:async(url,options)=>{assert.equal(url,'https://api.openai.com/v1/responses');sent=JSON.parse(options.body);return new Response(JSON.stringify(payload('Answer')));},prepareVideo:async()=>{throw Error('Unexpected video');}});
 const result=await ai.models.generateContent({...input,contents:[{role:'model',parts:[{text:'Previous answer'}]},...input.contents],config:{...input.config,systemInstruction:'Film-only policy'}});
 assert.equal(sent.store,false);assert.equal(sent.instructions,'Film-only policy');assert.equal(sent.input[0].role,'assistant');
 assert.equal(sent.service_tier,'default');assert.equal(sent.reasoning.effort,'low');
 assert.equal(sent.input[1].content[1].type,'input_image');assert.equal(sent.tools,undefined);
 assert.equal(result.text,'Answer');assert.equal(result.usageMetadata.totalTokenCount,13);
 assert.doesNotMatch(JSON.stringify(sent),/private-key/);
});
test('helper routing uses no reasoning and identical calls across clients share only the current operation',async()=>{
 let calls=0;const sent=[],rows=[];
 const deps={prepareVideo:async()=>[],fetch:async(_url,options)=>{calls++;sent.push(JSON.parse(options.body));return new Response(JSON.stringify(payload('Translated')));}};
 const a=new OpenAIProvider({apiKey:'key'},deps),b=new OpenAIProvider({apiKey:'key'},deps);
 const request={...input,model:'gpt-6-luna',contents:'Translate this supported fact',config:{maxOutputTokens:200}};
 await withAIUsage('chat',async()=>{await Promise.all([a.models.generateContent(request),b.models.generateContent(request)]);},'helpers',undefined,async row=>rows.push(row));
 assert.equal(calls,1);assert.equal(sent[0].reasoning.effort,'none');assert.equal(sent[0].max_output_tokens,200);
 assert.equal(rows.filter(row=>row.kind==='call').length,1);
 await a.models.generateContent(request);assert.equal(calls,2);
});
test('strict schemas preserve optional versus nullable fields, including references',()=>{
 const schema={type:'object',properties:{optional:{type:'string'},nullable:{anyOf:[{type:'string'},{type:'null'}]},nested:{$ref:'#/$defs/child'}},required:['nullable','nested'],$defs:{child:{type:'object',properties:{optional:{type:'string'}},required:[]}}};
 const strict=openAISchema(schema);assert.deepEqual(strict.required,['optional','nullable','nested']);assert.equal(strict.additionalProperties,false);
 assert.deepEqual(restoreOptionalFields({optional:null,nullable:null,nested:{optional:null}},schema),{nullable:null,nested:{}});
 const nested={type:'object',properties:{nested:{anyOf:[schema.$defs.child,{type:'null'}]}},required:['nested']};
 assert.deepEqual(restoreOptionalFields({nested:{optional:null}},nested),{nested:{}});
});
test('video is prepared once and only frames/transcript reach the API, never its signed URL',async()=>{
 let prepared=0,calls=0;const url='https://private.example/video?signature=secret';
 const ai=new OpenAIProvider({apiKey:'key'},{prepareVideo:async(_part,signal)=>{signal.throwIfAborted();prepared++;return [frame,{text:'Transcript'}];},fetch:async(_url,options)=>{calls++;const sent=JSON.parse(options.body);assert.doesNotMatch(JSON.stringify(sent),/signature|private.example/);return new Response(JSON.stringify(payload('Found')));}});
 const request={...input,contents:[{role:'user',parts:[{fileData:{mimeType:'video/mp4',fileUri:url},videoMetadata:{endOffset:'30s'}}]}]};
 await ai.models.generateContent(request);await ai.models.generateContent(request);assert.equal(prepared,1);assert.equal(calls,2);
});
test('stream deltas arrive separately and completion carries usage; broken streams fail',async()=>{
 const make=(events)=>new OpenAIProvider({apiKey:'key'},{prepareVideo:async()=>[],fetch:async()=>new Response(events.map(event=>'data: '+JSON.stringify(event)+'\n\n').join(''))});
 const ai=make([{type:'response.output_text.delta',delta:'Sa'},{type:'response.output_text.delta',delta:'lom'},{type:'response.completed',response:payload('Salom')}]);
 const chunks=[];for await(const part of await ai.models.generateContentStream(input))chunks.push(part);
 assert.deepEqual(chunks.map(x=>x.text).filter(Boolean),['Sa','lom']);assert.equal(chunks.at(-1).usageMetadata.totalTokenCount,13);
 await assert.rejects(async()=>{for await(const _ of await make([{type:'response.output_text.delta',delta:'Partial'}]).models.generateContentStream(input)){}},error=>error.code==='incomplete_stream');
});
test('abort and provider errors keep safe status/code and never retain raw response bodies',async()=>{
 let calls=0;const ai=new OpenAIProvider({apiKey:'key'},{prepareVideo:async()=>[],fetch:async()=>{calls++;return new Response(JSON.stringify({error:{code:'insufficient_quota',message:'PRIVATE SECRET'}}),{status:429});}});
 await assert.rejects(()=>ai.models.generateContent(input),error=>error.status===429&&error.code==='insufficient_quota'&&!error.message.includes('PRIVATE'));
 const controller=new AbortController();controller.abort(new DOMException('Stopped','AbortError'));
 await assert.rejects(()=>ai.models.generateContent({...input,config:{abortSignal:controller.signal}}),error=>error.name==='AbortError');assert.equal(calls,1);
});
