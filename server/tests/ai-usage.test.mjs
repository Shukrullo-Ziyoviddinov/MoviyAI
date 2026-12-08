import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withAIUsage,withIndependentAIUsage,recordAIUsage,noteAIUsageMovie,estimatedTokenCost,aiUsageStage,memoAIHelper} from '../dist/ai/utils/ai-usage.js';
import {compactKnownFacts} from '../dist/ai/utils/helper-payload.js';

test('standard cost separates cached input and includes reasoning only once',()=>{
 const usage={input_tokens:100000,output_tokens:10000,input_tokens_details:{cached_tokens:20000},output_tokens_details:{reasoning_tokens:5000}};
 assert.ok(Math.abs(estimatedTokenCost('gpt-6.2-sol',usage)-0.262)<1e-10);
 assert.ok(Math.abs(estimatedTokenCost('gpt-6-luna',usage)-0.0132)<1e-10);
 assert.equal(estimatedTokenCost('unknown',usage),null);
});
test('chat and later catalog attempts can be grouped by movie; scopes and stages remain isolated',async()=>{
 const rows=[],sink=async row=>rows.push(structuredClone(row));
 await Promise.all(['chat','catalog'].map(kind=>withAIUsage(kind,async()=>{
  await aiUsageStage(kind==='chat'?'recognition':'actor-facts',()=>recordAIUsage('gpt-6.2-sol',{input_tokens:10,output_tokens:2}));
  noteAIUsageMovie({title:'Example',year:2025});
  await withAIUsage('nested',()=>recordAIUsage('gpt-6-luna',{input_tokens:20,output_tokens:4}), 'ignored');
 },kind,undefined,sink)));
 const summaries=rows.filter(row=>row.kind==='summary');assert.equal(summaries.length,2);
 assert.equal(summaries[0].movieKey,summaries[1].movieKey);assert.notEqual(summaries[0].runId,summaries[1].runId);
 for(const row of summaries){assert.equal(row.calls,2);assert.equal(row.totalTokens,36);assert.equal(row.incomplete,false);}
 assert.deepEqual(rows.filter(row=>row.model==='gpt-6.2-sol').map(row=>row.stage).sort(),['actor-facts','recognition']);
});
test('failures and missing usage remain visible, persistence failure never breaks chat',async()=>{
 const rows=[];
 await assert.rejects(()=>withAIUsage('chat',async()=>{await recordAIUsage('gpt-6.2-sol',undefined,{status:'network_or_abort_unreported'});throw Error('stopped');},'failed',undefined,async row=>rows.push(row)),/stopped/);
 assert.equal(rows.at(-1).incomplete,true);assert.equal(rows.at(-1).outcome,'failed');
 assert.equal(rows[0].estimatedUsd,null);
 await withAIUsage('chat',()=>recordAIUsage('gpt-6-luna',{input_tokens:1,output_tokens:1}),'db-down',undefined,async()=>{throw Error('db-offline');});
});
test('background catalog work never gets attached to an inherited finished chat scope',async()=>{
 const rows=[],sink=async row=>rows.push(row);
 await withAIUsage('chat',async()=>{
  await recordAIUsage('gpt-6.2-sol',{input_tokens:10,output_tokens:2});
  await withIndependentAIUsage('catalog',()=>recordAIUsage('gpt-6-luna',{input_tokens:30,output_tokens:4}),'job',undefined,sink);
 },'chat-request',undefined,sink);
 const summaries=rows.filter(row=>row.kind==='summary');assert.equal(summaries.length,2);
 assert.equal(summaries.find(row=>row.scopeKind==='chat').calls,1);
 assert.equal(summaries.find(row=>row.scopeKind==='catalog').calls,1);
 assert.equal(summaries.find(row=>row.scopeKind==='catalog').scopeId,'job');
});
test('identical helper calls share in-flight work only in one operation; failures and cancellation are not cached',async()=>{
 let calls=0;const sink=async()=>{};
 const work=async()=>{calls++;return {answer:'ok'};};
 await withAIUsage('chat',async()=>{
  const [a,b]=await Promise.all([memoAIHelper('same',undefined,work),memoAIHelper('same',undefined,work)]);
  a.answer='changed';assert.equal(b.answer,'ok');assert.equal(calls,1);
  await assert.rejects(()=>memoAIHelper('bad',undefined,async()=>{throw Error('failed');}));
  assert.equal((await memoAIHelper('bad',undefined,work)).answer,'ok');
  const controller=new AbortController();controller.abort();await assert.rejects(()=>memoAIHelper('same',controller.signal,work));
 },'first',undefined,sink);
 await withAIUsage('chat',()=>memoAIHelper('same',undefined,work),'second',undefined,sink);assert.equal(calls,3);
});
test('known fact compaction removes repeated citations without mutating stored facts or losing values',()=>{
 const input={countries:{value:['USA'],sources:[{url:'https://example.com'}]},cast:[{name:'Actor',role:'Role',sources:[{url:'https://example.com'}]}]};
 assert.deepEqual(compactKnownFacts(input),{countries:{value:['USA']},cast:[{name:'Actor',role:'Role'}]});
 assert.equal(input.countries.sources.length,1);
});
