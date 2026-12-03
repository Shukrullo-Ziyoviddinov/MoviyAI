import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Short,ShortsJob} from '../dist/shorts/shorts.model.js';
import {Movie} from '../dist/models/Movie.js';
import {ChatTurn} from '../dist/ai/models/conversation.model.js';
import {beginShortCorrection,finishShortCorrection,drainShortCorrections,withShortPublication,preserveConversationShortCorrections} from '../dist/shorts/shorts-correction.js';
import {enqueueShort} from '../dist/shorts/shorts-enqueue.js';
import {runChatOperation} from '../dist/ai/utils/chat-operation.js';
import {restorableShortId,shortAssetNamespace} from '../dist/shorts/shorts-restoration.js';
import {createShortsAssetCleanup} from '../dist/shorts/shorts-asset-cleanup.js';

function harness(context){
 const jobs=[{_id:'root',source:{kind:'youtube',url:'https://www.youtube.com/watch?v=abcdefghijk'},movie:{title:'Wrong',year:2020},status:'completed',shortId:'short',token:'old-worker',manual:false}];
 const shorts=[{_id:'short',movieId:1,title:'Wrong',fileHash:'hash',videoKey:'retained-video',thumbnailKey:'retained-poster',status:'ready',likeCount:7,manual:false}];
 const turns=[];
 const movies=[1,2,3].map(id=>({id,title:{uz:`Film ${id}`,ru:`Film ${id}`},specs:{year:2020+id},catalogIdentity:{originalTitle:`Film ${id}`},description:{uz:{text:`Plot ${id}`}}}));
 const value=(row,key)=>key.split('.').reduce((v,k)=>v?.[k],row);
 const match=(row,filter)=>Object.entries(filter).every(([key,want])=>{
  if(key==='$or')return want.some(item=>match(row,item));const got=value(row,key);
  if(want&&typeof want==='object'&&!(want instanceof Date)){
   if('$ne'in want)return got!==want.$ne;
   if('$in'in want)return want.$in.includes(got);
   if('$lte'in want)return got<=want.$lte;
   if('$gt'in want)return got>want.$gt;
   if('$type'in want)return typeof got===want.$type;
  }
  return got===want;
 });
 const query=data=>({session(){return this;},select(){return this;},limit(n){if(Array.isArray(data))data=data.slice(0,n);return this;},maxTimeMS(){return this;},lean:async()=>structuredClone(data),then(resolve,reject){return Promise.resolve(structuredClone(data)).then(resolve,reject);}});
 const update=(rows,filter,patch)=>{const row=rows.find(row=>match(row,filter));if(!row)return query({matchedCount:0});Object.assign(row,patch.$set??{});for(const [k,v] of Object.entries(patch.$inc??{}))row[k]=(row[k]??0)+v;for(const k of Object.keys(patch.$unset??{}))delete row[k];return query({matchedCount:1});};
 for(const [model,rows] of [[ShortsJob,jobs],[Short,shorts],[Movie,movies],[ChatTurn,turns]]){
  context.mock.method(model,'find',filter=>query(rows.filter(row=>match(row,filter))));
  context.mock.method(model,'findOne',filter=>query(rows.find(row=>match(row,filter))??null));
  context.mock.method(model,'findById',id=>query(rows.find(row=>row._id===id)??null));
  context.mock.method(model,'updateOne',(filter,patch)=>update(rows,filter,patch));
  context.mock.method(model,'updateMany',(filter,patch)=>{for(const row of rows.filter(row=>match(row,filter)))update(rows,{_id:row._id},patch);return query({matchedCount:0});});
 }
 context.mock.method(ShortsJob.db,'startSession',async()=>({withTransaction:async work=>work({}),endSession:async()=>{}}));
 return {jobs,shorts,movies,turns,movie:id=>({title:`Film ${id}`,year:2020+id,catalogId:id,confidence:'high',sources:[],posters:[],titleUz:`Film ${id}`,titleRu:null})};
}

test('rejected Short is hidden, then the same ID/assets/likes attach to the newly verified movie',async context=>{
 const h=harness(context),ref=await beginShortCorrection('root','second');
 assert.equal(h.shorts[0].status,'review');assert.equal(h.jobs[0].correctionHold,true);
 await runChatOperation({signal:AbortSignal.timeout(1000),checkpoints:{},save:async()=>{},shortsCorrection:ref},()=>enqueueShort({fileUri:'https://www.youtube.com/watch?v=abcdefghijk',mimeType:'video/mp4',analysisSeconds:20},h.movie(2)));
 assert.equal(h.jobs.length,1);assert.equal(h.jobs[0].correctionState,'analyzing');
 await finishShortCorrection(ref,h.movie(2));await drainShortCorrections();
 assert.equal(h.shorts[0].movieId,2);assert.equal(h.shorts[0].status,'ready');assert.equal(h.shorts[0].likeCount,7);assert.equal(h.shorts[0].videoKey,'retained-video');assert.equal(h.shorts[0]._id,'short');
 const next=await beginShortCorrection('root','third');await finishShortCorrection(next,h.movie(3));await drainShortCorrections();assert.equal(h.shorts[0].movieId,3);assert.equal(h.shorts.length,1);
});

test('unidentified correction removes only the Short and schedules independent R2 cleanup',async context=>{
 const h=harness(context),ref=await beginShortCorrection('root','second');await finishShortCorrection(ref);await drainShortCorrections();
 assert.equal(h.shorts[0].status,'deleted');assert.equal(h.shorts[0].cleanupPending,true);assert.equal(h.jobs[0].status,'failed');assert.equal(h.jobs[0].correctionHold,true);assert.equal(h.movies.length,3);
});

test('older workers and results cannot overwrite or resurrect a newer rejection',async context=>{
 const h=harness(context),old=await beginShortCorrection('root','second');const current=await beginShortCorrection('root','third');
 await finishShortCorrection(old,h.movie(2));assert.equal(h.jobs[0].correctionState,'analyzing');
 let published=false;await assert.rejects(()=>withShortPublication({_id:'root',token:'old-worker'},async()=>{published=true;}),/SUPERSEDED/);assert.equal(published,false);
 await finishShortCorrection(current);await drainShortCorrections();await finishShortCorrection(old,h.movie(2));await drainShortCorrections();assert.equal(h.shorts[0].status,'deleted');
});

test('rejection before initial publication replaces the queued movie and does not publish the old one',async context=>{
 const h=harness(context);h.shorts.length=0;delete h.jobs[0].shortId;h.jobs[0].status='pending';
 const ref=await beginShortCorrection('root','second');
 await finishShortCorrection(ref,h.movie(2));await drainShortCorrections();
 assert.equal(h.shorts.length,0);assert.equal(h.jobs[0].movie.catalogId,2);assert.equal(h.jobs[0].status,'pending');assert.equal(h.jobs[0].correctionHold,false);
});

test('an abandoned recheck expires instead of retaining a wrong public Short forever',async context=>{
 const h=harness(context);await beginShortCorrection('root','second');h.jobs[0].correctionExpiresAt=new Date(0);await drainShortCorrections();
 assert.equal(h.shorts[0].status,'deleted');assert.equal(h.jobs[0].correctionState,'removed');
});

test('ordinary active publication remains allowed, but an expired worker cannot publish',async context=>{
 const h=harness(context);h.jobs[0].status='processing';h.jobs[0].leaseUntil=new Date(Date.now()+60000);
 assert.equal(await withShortPublication({_id:'root',token:'old-worker'},async()=> 'published'),'published');
 h.jobs[0].leaseUntil=new Date(0);
 await assert.rejects(()=>withShortPublication({_id:'root',token:'old-worker'},async()=> 'stale'),/SUPERSEDED/);
});

test('retry after a rejected deletion waits for cleanup, then permits explicit correction publication',async context=>{
 const h=harness(context),first=await beginShortCorrection('root','attempt-one');await finishShortCorrection(first);await drainShortCorrections();
 const retry=await beginShortCorrection('root','attempt-two');await finishShortCorrection(retry,h.movie(2));await drainShortCorrections();
 assert.equal(h.jobs[0].correctionHold,true);assert.equal(h.shorts[0].status,'deleted');
 h.shorts[0].cleanupPending=false;await drainShortCorrections();
 assert.equal(h.jobs[0].status,'pending');assert.equal(h.jobs[0].correctionHold,false);
 assert.equal(restorableShortId(h.jobs[0],h.shorts[0]),'short');
 h.shorts[0].recognitionRejected=false;assert.equal(restorableShortId(h.jobs[0],h.shorts[0]),null);
});

test('restored media uses new R2 keys and cleanup deletes only that precise namespace',async()=>{
 const hash='a'.repeat(64),asset=shortAssetNamespace(hash,'new-attempt',true);assert.notEqual(asset,hash);assert.equal(shortAssetNamespace(hash,'',false),hash);
 const removed=[];let completed=false;const row={_id:'short',fileHash:hash,assetHash:asset,videoKey:`shorts/${asset}/video.mp4`,thumbnailKey:`shorts/${asset}/poster.jpg`};
 await createShortsAssetCleanup({rows:async()=>[row],remove:async key=>{removed.push(key);},complete:async()=>{completed=true;},retry:async()=>{throw Error('unexpected');},now:()=>new Date()})();
 assert.equal(completed,true);assert.deepEqual(removed,[row.videoKey,row.thumbnailKey]);assert.ok(removed.every(key=>!key.includes(hash)));
});

test('deleting a chat transfers every completed correction before its outbox turns disappear',async context=>{
 const h=harness(context),ref=await beginShortCorrection('root','second');
 for(let i=0;i<15;i++)h.turns.push({_id:`turn-${i}`,userId:'alice',conversationId:'chat',status:'completed',movie:h.movie(2),shortsCorrection:ref,shortsCorrectionPending:true});
 await preserveConversationShortCorrections('alice','chat');assert.equal(h.turns.some(turn=>turn.shortsCorrectionPending),false);assert.equal(h.jobs[0].correctionState,'verified');
 h.turns.length=0;await drainShortCorrections();assert.equal(h.shorts[0].movieId,2);assert.equal(h.shorts[0].status,'ready');
});
