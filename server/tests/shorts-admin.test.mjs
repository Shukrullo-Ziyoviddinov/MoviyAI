import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { env } from '../dist/config/env.js';
import { signAdminSession } from '../dist/services/adminAccess.service.js';
import { requireShortsAdmin } from '../dist/shorts/admin/shorts-admin.routes.js';
import { createShortsAdminService } from '../dist/shorts/admin/shorts-admin.service.js';
import { shortsAdminRepository } from '../dist/shorts/admin/shorts-admin.repository.js';
import { createShortsAssetCleanup } from '../dist/shorts/shorts-asset-cleanup.js';
import { Short } from '../dist/shorts/shorts.model.js';
const id='a'.repeat(24), hash='b'.repeat(64);
const row=()=>({_id:id,movieId:42,title:'Short clip',description:'Film description',videoKey:`shorts/${hash}/video.mp4`,thumbnailKey:`shorts/${hash}/poster.jpg`,duration:12,fileHash:hash});

test('manual Short deletion removes only its own video and preserves the linked movie cover',async()=>{
 const record={...row(),manual:true,thumbnailKey:'',videoKey:`shorts/${hash}/video.mov`},removed=[];
 let done=false;
 await createShortsAssetCleanup({rows:async()=>[record],remove:async key=>{removed.push(key);},complete:async()=>{done=true;},retry:async()=>{throw Error('unexpected retry');},now:()=>new Date()})();
 assert.equal(done,true);assert.deepEqual(removed,[record.videoKey]);
});
function harness(){
 const record=row(),calls=[];
 const film={id:43,title:{uz:'Other film'},homeImgPoster:'/img/poster.jpg'};
 const deps={list:async query=>{calls.push(['list',query]);return[record];},movies:async ids=>{calls.push(['movies',ids]);return[];},movie:async movieId=>movieId===43?film:null,
  update:async(shortId,data)=>{calls.push(['update',shortId,data]);Object.assign(record,data);return record;},
  remove:async shortId=>{calls.push(['remove',shortId]);return true;},sign:async key=>`https://media.example/${key}`,wake:shortId=>{calls.push(['wake',shortId]);}};
 return{record,calls,deps,service:createShortsAdminService(deps)};
}

test('only valid admin-role sessions can access Shorts management',()=>{
 for(const token of [null,'invalid',jwt.sign({role:'user',userId:'user'},env.jwtSecret)]){
  let next=false,status=0;
  requireShortsAdmin({header:()=>token?`Bearer ${token}`:undefined},{status(value){status=value;return this;},json(){}},()=>{next=true;});
  assert.equal(status,401);assert.equal(next,false);
 }
 let next=false;
 requireShortsAdmin({header:()=>`Bearer ${signAdminSession('Test admin','')}`},{status(){throw Error('must authorize');}},()=>{next=true;});
 assert.equal(next,true);
});

test('edit accepts only title, description and an existing movie; media keys never come from the client',async()=>{
 const h=harness(),before=row();
 const result=await h.service.update(id,{title:'  Updated title ',description:'Updated description',movieId:43});
 assert.equal(result.movieId,43);assert.equal(result.movie.id,43);assert.equal(result.title,'Updated title');
 assert.equal(h.record.videoKey,before.videoKey);assert.equal(h.record.thumbnailKey,before.thumbnailKey);
 await assert.rejects(h.service.update(id,{title:'X',description:'',movieId:999}),error=>error.status===400);
 await assert.rejects(h.service.update(id,{title:'X',description:'',movieId:43,videoKey:'chatvideo/private'}),error=>error.status===400);
 await assert.rejects(h.service.update('bad',{title:'X',description:'',movieId:43}),error=>error.status===400);
 await assert.rejects(h.service.update(id,{title:' ',description:'',movieId:43}),error=>error.status===400);
});

test('admin listing is bounded and joins linked movies without leaking R2 keys',async()=>{
 const h=harness(),result=await h.service.page({q:'clip',limit:'12'});
 assert.equal(result.items.length,1);assert.equal(result.items[0].movie,null);
 assert.equal(result.items[0].videoKey,undefined);assert.equal(result.items[0].fileHash,undefined);
 assert.deepEqual(h.calls[1],['movies',[42]]);
 await assert.rejects(h.service.page({limit:100}),error=>error.status===400);
});

test('durable deletion succeeds even if its immediate cleanup wake fails',async()=>{
 const h=harness();h.deps.wake=()=>{throw Error('timer unavailable');};
 const result=await createShortsAdminService(h.deps).remove(id);
 assert.deepEqual(result,{id,cleanupPending:true});assert.equal(h.calls[0][0],'remove');
});

test('repository updates only ready Shorts and tombstones deletion while retaining cleanup/fingerprint references',async()=>{
 const original=Short.findOneAndUpdate,calls=[];
 Short.findOneAndUpdate=(filter,update,options)=>{calls.push({filter,update,options});return{select(){return this;},lean:async()=>row()};};
 try{
  await shortsAdminRepository.update(id,{title:'Edit',description:'Desc',movieId:43});
  assert.equal(calls[0].filter.status,'ready');assert.deepEqual(Object.keys(calls[0].update.$set),['title','description','movieId']);
  await shortsAdminRepository.remove(id);
  assert.equal(calls[1].update.$set.status,'deleted');assert.equal(calls[1].update.$set.cleanupPending,true);
  assert.equal(calls[1].update.$unset,undefined);
 }finally{Short.findOneAndUpdate=original;}
});

test('asset cleanup deletes only the Shorts pair; partial R2 failure preserves a retryable tombstone',async()=>{
 const record=row(),objects=new Set([record.videoKey,record.thumbnailKey,'chatvideo/original','movieimg/poster']),removed=[];
 let failPoster=true,done=false;
 const cleanup=createShortsAssetCleanup({rows:async()=>done?[]:[record],remove:async key=>{removed.push(key);if(key.endsWith('poster.jpg')&&failPoster)throw Error('R2 offline');objects.delete(key);},
  complete:async()=>{done=true;},retry:async(_id,attempts,when)=>{record.cleanupAttempts=attempts;assert.ok(when>new Date());},now:()=>new Date()});
 await cleanup(id);assert.equal(done,false);assert.equal(record.cleanupAttempts,1);assert.ok(objects.has(record.thumbnailKey));
 failPoster=false;await cleanup(id);assert.equal(done,true);assert.equal(objects.has(record.thumbnailKey),false);
 assert.ok(objects.has('chatvideo/original'));assert.ok(objects.has('movieimg/poster'));assert.ok(removed.every(key=>key.startsWith('shorts/')));
});

test('corrupt cleanup keys never delete a chat video or movie poster',async()=>{
 let removed=0;
 const cleanup=createShortsAssetCleanup({rows:async()=>[{...row(),videoKey:'chatvideo/private'}],remove:async()=>{removed++;},complete:async()=>{throw Error('must not complete');},retry:async()=>{},now:()=>new Date()});
 await cleanup();assert.equal(removed,0);
});
