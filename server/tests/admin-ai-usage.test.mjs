import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usageTotals,createAdminAIUsageService} from '../dist/admin-ai-usage/admin-ai-usage.service.js';
import {usageMovieKey,movieUsagePipeline,usageFacetPipeline} from '../dist/admin-ai-usage/admin-ai-usage.repository.js';

test('movie usage identity preserves title/version/year and combines verified historical catalogue keys',async()=>{
 const expected=usageMovieKey('Original Title',2004),old=usageMovieKey('Original Title',null);let called;
 const service=createAdminAIUsageService({movie:async()=>({id:8001,title:{uz:'Mahalliy nom'},specs:{year:2004},catalogIdentity:{originalTitle:'Original Title'}}),
  linkedKeys:async()=>[old,old],aggregate:async(keys,id)=>{called={keys,id};return {};}});
 const result=await service('8001');assert.equal(result.movie.title,'Mahalliy nom');assert.deepEqual(called,{keys:[expected,old],id:8001});
 assert.notEqual(usageMovieKey('Original Title',2004),usageMovieKey('Original Title',2024));
 assert.notEqual(usageMovieKey('Original Title 2',2004),expected);
 assert.equal(usageMovieKey('ORIGINAL TITLE',2004),expected);
 assert.equal(result.totals.calls,0);assert.equal(result.totals.firstAt,null);
});
test('all-time summary does not restrict to found films or count run summaries as billed calls',async()=>{
 let parameters;
 const service=createAdminAIUsageService({movie:async()=>{throw Error('unexpected');},linkedKeys:async()=>{throw Error('unexpected');},
  aggregate:async(...args)=>{parameters=args;return {totals:[{calls:4,inputTokens:1000,outputTokens:50,reasoningTokens:20,cachedTokens:100,estimatedUsd:0.025,unreportedCalls:1}],stages:[{_id:'recognition',calls:2,estimatedUsd:0.02}],models:[]};}});
 const result=await service();assert.deepEqual(parameters,[undefined,undefined]);assert.equal(result.movie,null);
 assert.equal(result.totals.totalTokens,1050);assert.equal(result.totals.reasoningTokens,20);assert.equal(result.totals.unreportedCalls,1);
 assert.equal(result.stages[0].key,'recognition');assert.equal(result.basis,'standard-list-estimate');
 const group=usageFacetPipeline()[0].$facet.totals[0].$group;
 assert.deepEqual(group.calls,{$sum:1});assert.deepEqual(group.estimatedUsd,{$sum:'$record.estimatedUsd'});
});
test('single-film lookup reads actual per-call records once and excludes shared multi-film recommendation runs',()=>{
 const pipeline=movieUsagePipeline(['key'],8001),match=pipeline[0].$match;
 assert.equal(match.kind,'summary');assert.deepEqual(match['record.movies.1'],{$exists:false});
 assert.deepEqual(match.$or,[{movieKey:{$in:['key']}},{'record.movies.catalogId':8001}]);
 assert.equal(pipeline[1].$lookup.localField,'runId');assert.deepEqual(pipeline[1].$lookup.pipeline,[{$match:{kind:'call'}}]);
 assert.deepEqual(pipeline[3],{$replaceRoot:{newRoot:'$calls'}});
 // Actual calls are joined at read time, including late calls after a summary.
 assert.equal(JSON.stringify(pipeline).includes('$record.stages'),false);
});
test('invalid IDs never reach the database; missing movie is distinguished from no spending data',async()=>{
 let reads=0;
 const service=createAdminAIUsageService({movie:async()=>{reads++;return null;},linkedKeys:async()=>[],aggregate:async()=>{throw Error('unexpected');}});
 for(const id of ['-1','0','1.5','Infinity','8001x',{$gt:0},['8001'],'99999999999999999999'])await assert.rejects(()=>service(id),e=>e.status===400);
 assert.equal(reads,0);await assert.rejects(()=>service('8001'),e=>e.status===404);assert.equal(reads,1);
 assert.equal(usageTotals({estimatedUsd:NaN,calls:-5}).calls,0);
});
test('usage endpoints require a signed admin session and perform no AI requests',async()=>{
 const routes=new Map();let auth,reads=0;
 const source=readFileSync(new URL('../dist/admin-ai-usage/admin-ai-usage.routes.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace('export default router;','');
 const deps={Router:()=>({use:fn=>{auth=fn;},get:(path,handler)=>routes.set(path,handler)}),readAdminSession:token=>token==='valid-admin',asyncHandler:fn=>fn,
  adminAIUsageService:async id=>{reads++;return {id};}};
 new Function(...Object.keys(deps),source)(...Object.values(deps));
 let status=0,next=0,cache,body;const response={status:n=>{status=n;return response;},json:value=>{body=value;return response;},set:(key,value)=>{cache=[key,value];return response;}};
 for(const header of [undefined,'Bearer user-token','Basic valid-admin']){auth({header:()=>header},response,()=>next++);assert.equal(status,401);}
 assert.equal(next,0);assert.equal(reads,0);
 auth({header:()=>'Bearer valid-admin'},response,()=>next++);assert.equal(next,1);
 await routes.get('/movies/:id')({params:{id:'8001'}},response);assert.equal(body.data.id,'8001');assert.deepEqual(cache,['Cache-Control','no-store']);
 await routes.get('/')({},response);assert.equal(reads,2);
});
