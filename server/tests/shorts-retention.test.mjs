import test from 'node:test';
import assert from 'node:assert/strict';
import { createShortsSourceRetention } from '../dist/shorts/shorts-source-retention.js';
import { createShortsSourceDeletion } from '../dist/shorts/shorts-source-deletion.js';
import { findPublishedReservation } from '../dist/shorts/shorts-publication.js';
const key=`chatvideo/chat/request/0-${'a'.repeat(64)}`, shortKey=`shorts/${'b'.repeat(64)}/video.mp4`;
function harness() {
 let now=new Date(), failDelete=false;
 const job={_id:'job',status:'pending',createdAt:now,sourceRetainUntil:new Date(+now+86400000),leaseUntil:new Date(0)};
 const rows=new Map(), objects=new Set([key,shortKey]), calls=[];
 const deps={
  jobs:async()=>['pending','processing','retry'].includes(job.status)?[{...job}]:[],
  expire:async observed=>{if(job.status!==observed.status)return false;job.status='failed';return true;},
  defer:async key=>{if(!rows.has(key))rows.set(key,{_id:key,attempts:0,nextAttemptAt:new Date(0)});},now:()=>now,
 };
 let retention=createShortsSourceRetention(deps);
 const drain=createShortsSourceDeletion({
  rows:async target=>[...rows.values()].filter(row=>target?row._id===target:row.nextAttemptAt<=now),
  held:key=>retention.held(key),remove:async key=>{if(failDelete)throw Error('storage offline');calls.push(key);objects.delete(key);},
  complete:async key=>{rows.delete(key);},retry:async(key,attempts,when)=>{Object.assign(rows.get(key),{attempts,nextAttemptAt:when});},now:()=>now,
 });
 return {job,rows,objects,calls,drain,get retention(){return retention;},restart(){retention=createShortsSourceRetention(deps);},advance(ms){now=new Date(+now+ms);},fail(value){failDelete=value;}};
}

test('deleting a chat transfers source deletion durably; Shorts completion removes only the original immediately', async () => {
 const h=harness();
 assert.equal(await h.retention.deferDeletion(key),true);assert.ok(h.rows.has(key));
 // Chat DB references may now disappear; the separate deletion row owns the key.
 await h.drain(); assert.ok(h.objects.has(key));assert.deepEqual(h.calls,[]);
 h.restart();h.job.status='completed';
 // Explicit completion wake ignores the earlier deferred retry time.
 await h.drain(key);assert.equal(h.objects.has(key),false);assert.ok(h.objects.has(shortKey));assert.equal(h.rows.size,0);
});

for(const status of ['completed','duplicate','failed'])test(`${status} Shorts tasks do not delay deletion`, async()=>{
 const h=harness();h.job.status=status;
 assert.equal(await h.retention.deferDeletion(key),false);assert.equal(h.rows.size,0);
});

test('duplicate detection and terminal failure both release a previously queued deletion', async () => {
 for(const status of ['duplicate','failed']){
  const h=harness();await h.retention.deferDeletion(key);h.job.status=status;await h.drain(key);
  assert.equal(h.objects.has(key),false);assert.ok(h.objects.has(shortKey));
 }
});

test('live copying remains protected at retention expiry; a crashed expired task cannot hold the source forever', async()=>{
 const h=harness();h.job.status='processing';h.job.leaseUntil=new Date(+h.job.sourceRetainUntil+60000);
 await h.retention.deferDeletion(key);h.advance(86400001);await h.drain(key);assert.ok(h.objects.has(key));
 h.advance(60001);await h.drain(key);assert.equal(h.job.status,'failed');assert.equal(h.objects.has(key),false);
});

test('R2 failure preserves the deletion key and retries without touching the Shorts copy', async()=>{
 const h=harness();await h.retention.deferDeletion(key);h.job.status='completed';h.fail(true);await h.drain(key);
 assert.ok(h.rows.has(key));assert.equal(h.rows.get(key).attempts,1);assert.ok(h.objects.has(key));
 h.fail(false);h.restart();await h.drain(key);assert.equal(h.objects.has(key),false);assert.ok(h.objects.has(shortKey));
});

test('Shorts and public asset namespaces cannot acquire a source hold', async()=>{
 const h=harness();assert.equal(await h.retention.deferDeletion(shortKey),false);
 assert.equal(await h.retention.deferDeletion('movieimg/poster.jpg'),false);assert.equal(h.rows.size,0);
});

test('finishing during deletion registration permits immediate ordinary deletion', async()=>{
 let completed=false,queued=false;
 const retention=createShortsSourceRetention({jobs:async()=>completed?[]:[{_id:'j',status:'pending',createdAt:new Date()}],
  expire:async()=>false,defer:async()=>{queued=true;completed=true;},now:()=>new Date()});
 assert.equal(await retention.deferDeletion(key),false);assert.equal(queued,true);
});

test('successful R2 deletion followed by a DB failure remains safely retryable and is not lost', async()=>{
 let record={_id:key,attempts:0}, removed=0, failCommit=true;
 const drain=createShortsSourceDeletion({rows:async()=>record?[record]:[],held:async()=>false,
  remove:async()=>{removed++;},complete:async()=>{if(failCommit)throw Error('DB temporarily offline');record=null;},
  retry:async(_key,attempts,when)=>{Object.assign(record,{attempts,nextAttemptAt:when});},now:()=>new Date()});
 await drain(key);assert.ok(record);assert.equal(record.attempts,1);
 failCommit=false;await drain(key);assert.equal(record,null);assert.equal(removed,2); // S3 DELETE is idempotent.
});

test('repeated profile/chat deletion requests keep one durable source-deletion record', async()=>{
 const h=harness();await h.retention.deferDeletion(key);await h.retention.deferDeletion(key);
 assert.equal(h.rows.size,1);h.job.status='completed';await h.drain(key);await h.drain(key);
 assert.deepEqual(h.calls,[key]);assert.ok(h.objects.has(shortKey));
});

test('an already published pair releases the source even if the job status is stale after a crash', async()=>{
 const video=`shorts/${'b'.repeat(64)}/video.mp4`, poster=`shorts/${'b'.repeat(64)}/poster.jpg`;
 let lookups=0;
 const lookup=async(v,p)=>{lookups++;assert.equal(v,video);assert.equal(p,poster);return{_id:'published',movieId:42};};
 const row={_id:'job',status:'processing',createdAt:new Date(),leaseUntil:new Date(Date.now()+60000),reservedVideoKey:video,reservedThumbnailKey:poster};
 const retention=createShortsSourceRetention({jobs:async()=>[row],published:async row=>Boolean(await findPublishedReservation(row,lookup)),
  expire:async()=>{throw Error('must not expire a completed publication');},defer:async()=>{throw Error('must not hold the original');},now:()=>new Date()});
 assert.equal(await retention.deferDeletion(key),false);assert.equal(lookups,1);
 assert.equal(await findPublishedReservation({...row,reservedThumbnailKey:'movieimg/not-a-short.jpg'},lookup),null);assert.equal(lookups,1);
});

test('a partially uploaded pair without a published Short still protects the original', async()=>{
 let queued=false;
 const row={_id:'job',status:'processing',createdAt:new Date(),leaseUntil:new Date(Date.now()+60000),reservedVideoKey:shortKey,reservedThumbnailKey:shortKey.replace('video.mp4','poster.jpg')};
 const retention=createShortsSourceRetention({jobs:async()=>[row],published:async row=>Boolean(await findPublishedReservation(row,async()=>null)),
  expire:async()=>false,defer:async()=>{queued=true;},now:()=>new Date()});
 assert.equal(await retention.deferDeletion(key),true);assert.equal(queued,true);
});
