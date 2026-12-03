import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AI_CONFIG} from '../dist/ai/config/ai.config.js';
import {searchWeb,searchImages} from '../dist/ai/services/serper.service.js';
import {moviePosterQuery} from '../dist/ai/utils/movie-poster-query.js';
import {briefMovieResponse} from '../dist/ai/services/movie-brief.service.js';

test('brief and catalogue poster discovery reuse one paid image search',async context=>{
 const previous=AI_CONFIG.serperApiKey;AI_CONFIG.serperApiKey='poster-reuse-test';context.after(()=>{AI_CONFIG.serperApiKey=previous;});
 let calls=0;context.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({images:[{title:'Poster Example 2014',imageUrl:'https://example.com/poster.jpg'}],credits:1});});
 const film={title:'Poster Example',titleUz:null,titleRu:null,year:2014,confidence:'high',sources:[],posters:[]};
 const reply=await briefMovieResponse(film,AbortSignal.timeout(1000),{searchImages,findLinks:async()=>[],select:async items=>items});
 assert.equal(reply.movie.posters.length,1);
 const result=await searchImages(moviePosterQuery(film.title,film.year),{num:10});
 assert.equal(result.images.length,1);assert.equal(calls,1);
});
import {SerperResultCache} from '../dist/ai/utils/serper-result-cache.js';

test('completed public evidence is reused across calls, without sharing mutable responses or mixing options',async context=>{
 const previous=AI_CONFIG.serperApiKey;AI_CONFIG.serperApiKey='cache-test';context.after(()=>{AI_CONFIG.serperApiKey=previous;});
 let calls=0;context.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({organic:[{title:'Film',link:'https://example.com/film',position:1}],credits:1});});
 const a=await searchWeb('cache test film',{num:4,hl:'uz'});a.organic[0].title='mutated';
 const b=await searchWeb(' cache test film ',{hl:'uz',num:4});
 assert.equal(calls,1);assert.equal(b.organic[0].title,'Film');
 await searchWeb('cache test film',{num:4,hl:'ru'});assert.equal(calls,2);
 const stop=new AbortController();stop.abort();assert.throws(()=>searchWeb('cache test film',{num:4,hl:'uz'},stop.signal));assert.equal(calls,2);
});

test('empty and failed searches are not cached',async context=>{
 const previous=AI_CONFIG.serperApiKey;AI_CONFIG.serperApiKey='cache-empty-test';context.after(()=>{AI_CONFIG.serperApiKey=previous;});
 let calls=0;context.mock.method(globalThis,'fetch',async()=>{calls++;return calls===1?new Response('',{status:503}):Response.json({organic:[]});});
 await assert.rejects(searchWeb('empty cache test'));
 await searchWeb('empty cache test');await searchWeb('empty cache test');assert.equal(calls,3);
});

test('evidence cache expires and evicts within its memory budget',()=>{
 let now=0;const cache=new SerperResultCache(10,20,()=>now);
 cache.set('a',{a:'12345'});cache.set('b',{b:'12345'});
 assert.equal(cache.get('a'),undefined);assert.deepEqual(cache.get('b'),{b:'12345'});
 now=11;assert.equal(cache.get('b'),undefined);
});

test('a provider phase budget cancels Serper without changing the wire payload',async context=>{
 const previous=AI_CONFIG.serperApiKey;AI_CONFIG.serperApiKey='test-key';context.after(()=>{AI_CONFIG.serperApiKey=previous;});
 const controller=new AbortController();let observed;
 context.mock.method(globalThis,'fetch',async(_url,options)=>{
  observed=options.signal;assert.deepEqual(JSON.parse(options.body),{q:'film',num:4});
  return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
 });
 const work=searchWeb('film',{num:4},controller.signal);controller.abort();
 await assert.rejects(work);assert.equal(observed.aborted,true);
});
test('an already cancelled provider phase never starts a Serper request',context=>{
 let called=false;context.mock.method(globalThis,'fetch',async()=>{called=true;throw Error('must not run');});
 const controller=new AbortController();controller.abort();
 assert.throws(()=>searchWeb('film',{},controller.signal));assert.equal(called,false);
});
