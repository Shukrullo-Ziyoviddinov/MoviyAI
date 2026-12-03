import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withSerperUsage,serperStage,recordSerperUsage} from '../dist/ai/utils/serper-usage.js';

test('parallel scopes and stages stay separate; cache hits never add credits',async context=>{
 const logs=[];context.mock.method(console,'info',(_label,row)=>logs.push(row));
 await Promise.all(['a','b'].map(id=>withSerperUsage('chat',async()=>{
  await serperStage('actor-evidence',async()=>{recordSerperUsage('request','search');await Promise.resolve();recordSerperUsage('response','search',id==='a'?2:3);});
  await withSerperUsage('nested',async()=>serperStage('posters',()=>recordSerperUsage('cache-hit','images')));
 },id)));
 const summaries=logs.filter(row=>row.event==='summary');assert.equal(summaries.length,2);
 for(const row of summaries){assert.equal(row.requests,1);assert.equal(row.cacheHits,1);assert.equal(row.exactCredits,row.scopeId==='a'?2:3);assert.equal(row.stages.posters.credits,0);}
});

test('unknown or interrupted requests never report an exact zero bill',async context=>{
 const logs=[];context.mock.method(console,'info',(_label,row)=>logs.push(row));
 await assert.rejects(withSerperUsage('catalog',async()=>{recordSerperUsage('request','search');throw Error('failed');},'failure'));
 await withSerperUsage('chat',async()=>{recordSerperUsage('request','search');recordSerperUsage('response','search');},'missing');
 const summaries=logs.filter(row=>row.event==='summary');assert.equal(summaries[0].outcome,'failed');assert.equal(summaries[0].exactCredits,null);assert.equal(summaries[1].exactCredits,null);assert.equal(summaries[1].unreported,1);
});
