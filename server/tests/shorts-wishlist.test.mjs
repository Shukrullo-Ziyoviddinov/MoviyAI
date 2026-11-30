import test from 'node:test';
import assert from 'node:assert/strict';
import { Movie } from '../dist/models/Movie.js';
import { Wishlist } from '../dist/models/Wishlist.js';
import { setWishlistMovie } from '../dist/services/wishlist.service.js';
import { setWishlistItem } from '../dist/controllers/wishlist.controller.js';
test('Shorts wishlist saves the linked movie once per owner, including retries and multiple clips of that movie',async()=>{
  const original={exists:Movie.exists,init:Wishlist.init,update:Wishlist.updateOne,remove:Wishlist.deleteOne},rows=new Set();
  Movie.exists=async filter=>filter.id===42?{_id:'movie'}:null;Wishlist.init=async()=>{};
  Wishlist.updateOne=async(filter,update,options)=>{assert.equal(typeof filter.movieId,'number');assert.equal(options.upsert,true);assert.deepEqual(update.$setOnInsert,filter);rows.add(`${filter.userId}:${filter.movieId}`);};
  Wishlist.deleteOne=async filter=>{rows.delete(`${filter.userId}:${filter.movieId}`);};
  try{
    await Promise.all(Array.from({length:10},()=>setWishlistMovie('owner',42,true)));assert.deepEqual([...rows],['owner:42']);
    await setWishlistMovie('other-owner',42,true);assert.equal(rows.size,2);
    assert.deepEqual(await setWishlistMovie('owner',42,false),{saved:false,movieId:42});await setWishlistMovie('owner',42,false);assert.deepEqual([...rows],['other-owner:42']);
    await assert.rejects(setWishlistMovie('owner',999,true),error=>error.status===404);assert.equal(rows.size,1);
  }finally{Movie.exists=original.exists;Wishlist.init=original.init;Wishlist.updateOne=original.update;Wishlist.deleteOne=original.remove;}
});
test('wishlist endpoint rejects Shorts IDs and client-supplied ownership',async()=>{
  for(const [movieId,body] of [['a'.repeat(24),{saved:true}],['0',{saved:true}],['42',{saved:true,userId:'other'}],['42',{saved:'true'}]]){
    let status=0;
    await setWishlistItem({params:{movieId},body,userId:'owner'},{status(value){status=value;return this;},json(){}});
    assert.equal(status,400);
  }
});
