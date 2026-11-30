import test from 'node:test';
import assert from 'node:assert/strict';
import { createShortLikesService } from '../dist/shorts/shorts-likes.service.js';
import { ShortLike } from '../dist/shorts/shorts-likes.model.js';
const first='a'.repeat(24),second='b'.repeat(24);
function harness(){
  const rows=new Map([[first,{likeCount:0}],[second,{likeCount:0}]]),likes=new Set();let queue=Promise.resolve(),fail=false;
  const key=(id,user)=>`${id}:${user}`;
  const deps={
    transaction(work){const result=queue.then(async()=>{const beforeRows=structuredClone(rows),beforeLikes=new Set(likes);try{return await work({});}catch(error){rows.clear();for(const [id,row] of beforeRows)rows.set(id,row);likes.clear();for(const value of beforeLikes)likes.add(value);throw error;}});queue=result.catch(()=>{});return result;},
    short:async id=>rows.get(id)??null,liked:async(id,user)=>likes.has(key(id,user)),
    insert:async(id,user)=>{if(likes.has(key(id,user)))throw Object.assign(Error('duplicate'),{code:11000});likes.add(key(id,user));},
    remove:async(id,user)=>{likes.delete(key(id,user));},
    increment:async(id,delta)=>{if(fail)throw Error('DB write failed');const row=rows.get(id);if(!row)return null;row.likeCount+=delta;return row;},
  };
  return {service:createShortLikesService(deps),rows,likes,setFail:value=>{fail=value;}};
}
test('likes are isolated per Shorts ID even when clips belong to the same film; retrying PUT is idempotent',async()=>{
  const h=harness();
  await Promise.all(Array.from({length:10},()=>h.service.set(first,'user-1',{liked:true})));
  assert.equal(h.rows.get(first).likeCount,1);assert.equal(h.rows.get(second).likeCount,0);
  await h.service.set(second,'user-1',{liked:true});assert.equal(h.rows.get(second).likeCount,1);
  await Promise.all(['user-2','user-3'].map(user=>h.service.set(first,user,{liked:true})));
  assert.equal((await h.service.read(first,'user-1')).likeCount,3);
  assert.equal((await h.service.read(first,'user-1')).liked,true);assert.equal((await h.service.read(first)).liked,false);
  await Promise.all(Array.from({length:5},()=>h.service.set(first,'user-1',{liked:false})));
  assert.equal(h.rows.get(first).likeCount,2);assert.equal(h.rows.get(second).likeCount,1);assert.equal((await h.service.read(first,'user-1')).liked,false);
  assert.ok(ShortLike.schema.indexes().some(([fields,options])=>fields.shortId===1&&fields.userId===1&&options.unique));
});
test('counter and user-like changes roll back together on failure',async()=>{
  const h=harness();h.setFail(true);
  await assert.rejects(h.service.set(first,'user-1',{liked:true}));
  assert.equal(h.likes.size,0);assert.equal(h.rows.get(first).likeCount,0);
  h.setFail(false);await h.service.set(first,'user-1',{liked:true});assert.equal(h.rows.get(first).likeCount,1);
});
test('invalid, anonymous and deleted-short mutations never create likes; unlike cannot go negative',async()=>{
  const h=harness();
  await assert.rejects(h.service.set('bad','user-1',{liked:true}),error=>error.status===400);
  await assert.rejects(h.service.set(first,'',{liked:true}),error=>error.status===401);
  await assert.rejects(h.service.set(first,'user-1',{liked:true,userId:'other'}),error=>error.status===400);
  h.rows.delete(second);await assert.rejects(h.service.set(second,'user-1',{liked:true}),error=>error.status===404);
  await h.service.set(first,'user-1',{liked:false});assert.equal(h.rows.get(first).likeCount,0);assert.equal(h.likes.size,0);
});
