import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adminToday,adminDayRange,parseDailyContent,dailyContentCursor} from '../dist/admin-content/admin-content.validation.js';
import {dailyContentFilter} from '../dist/admin-content/admin-content.repository.js';
import {createDailyContentService} from '../dist/admin-content/admin-content.service.js';
const date='2026-12-04',at=new Date('2026-12-04T07:00:00.000Z');
test('a selected admin day includes exactly Toshkent midnight to the following midnight',()=>{
 const range=adminDayRange(date);
 assert.equal(range.start.toISOString(),'2026-12-03T19:00:00.000Z');
 assert.equal(range.end.toISOString(),'2026-12-04T19:00:00.000Z');
 assert.equal(adminToday(new Date('2026-12-03T20:00:00Z')),date);
 assert.equal(adminToday(new Date('2026-12-03T18:59:59Z')),'2026-12-03');
 assert.equal(adminDayRange('2024-02-29').end.toISOString(),'2024-02-29T19:00:00.000Z');
});
test('invalid dates, query kinds, limits and injection-shaped input return 400',()=>{
 for(const raw of [{date:'2026-02-30'},{date:'2026-13-01'},{date:'bad'},{date:['2026-12-04']},
  {date,kind:'actors'},{date,limit:0},{date,limit:1000},{date,limit:'abc'},{date,unknown:'x'},{date,cursor:'../bad'}]){
  assert.throws(()=>parseDailyContent(raw),error=>error.status===400);
 }
 assert.equal(parseDailyContent({date}).limit,12);
 for(const q of ['Film\u0000name','Film\u0001name','Film\u007fname'])assert.throws(()=>parseDailyContent({date,q}),error=>error.status===400);
});
test('cursors bind to content kind, day and search and carry the last visible createdAt/id',()=>{
 const query=parseDailyContent({date,kind:'movies',q:'Film'});
 const cursor=dailyContentCursor(query,{_id:'a'.repeat(24),createdAt:at});
 const restored=parseDailyContent({date,kind:'movies',q:'Film',cursor});
 assert.equal(restored.after.id,'a'.repeat(24));assert.equal(restored.after.at.toISOString(),at.toISOString());
 for(const extra of [{kind:'shorts'},{date:'2026-12-05'},{q:'Other'}])assert.throws(()=>parseDailyContent({date,kind:'movies',q:'Film',cursor,...extra}),e=>e.status===400);
 const outside=dailyContentCursor(query,{_id:'a'.repeat(24),createdAt:new Date('2026-12-05T07:00:00Z')});
 assert.throws(()=>parseDailyContent({date,q:'Film',cursor:outside}),e=>e.status===400);
});
test('repository filters creation time, not film year or update time, and combines cursor/search predicates',()=>{
 const base=parseDailyContent({date,kind:'shorts',q:'Film.*'});
 const cursor=dailyContentCursor(base,{_id:'b'.repeat(24),createdAt:at});
 const query=parseDailyContent({date,kind:'shorts',q:'Film.*',cursor});
 const filter=dailyContentFilter(query);
 assert.equal(filter.status,'ready');assert.deepEqual(filter.$and[0],{createdAt:{$gte:query.start,$lt:query.end}});
 assert.deepEqual(filter.$and[1],{$or:[{createdAt:{$lt:at}},{createdAt:at,_id:{$lt:'b'.repeat(24)}}]});
 assert.equal(filter.$and[2].$or[0].title.$regex,'Film\\.\\*');
 assert.equal(JSON.stringify(filter).includes('updatedAt'),false);assert.equal(JSON.stringify(filter).includes('specs.year'),false);
 assert.equal(dailyContentFilter(parseDailyContent({date,kind:'movies'})).status,undefined);
});
test('maximum-length Unicode search terms keep a usable cursor',()=>{
 for(const q of [String.fromCharCode(0x6f22).repeat(120),'"'.repeat(120),String.fromCharCode(0xd800).repeat(120)]){
  const base=parseDailyContent({date,q}),cursor=dailyContentCursor(base,{_id:'a'.repeat(24),createdAt:at});
  assert.equal(parseDailyContent({date,q,cursor}).after.id,'a'.repeat(24));
 }
});
test('movies and Shorts use independent repository branches and bounded pages',async()=>{
 const calls=[],rows=Array.from({length:3},(_,i)=>({_id:String(3-i).repeat(24),id:8001+i,createdAt:at,title:{uz:'Film'}}));
 const service=createDailyContentService({movies:async q=>{calls.push(q);return rows;},shorts:async()=>{throw Error('Wrong branch');},
  movieRefs:async()=>{throw Error('Unnecessary join');},sign:async()=>{throw Error('Unnecessary signing');}});
 const page=await service({date,kind:'movies',limit:2});
 assert.equal(page.items.length,2);assert.equal(page.items[0].movie.id,8001);assert.equal(page.hasMore,true);
 const cursor=parseDailyContent({date,kind:'movies',cursor:page.nextCursor});assert.equal(cursor.after.id,rows[1]._id);
 assert.equal(calls[0].limit,2);assert.equal(page.timeZone,'Asia/Tashkent');
});
test('Shorts response signs only visible videos and joins their own movie IDs once',async()=>{
 const signed=[],ids=[];
 const service=createDailyContentService({movies:async()=>{throw Error('Wrong branch');},
  shorts:async()=>[0,1,2].map(i=>({_id:String(i+1).repeat(24),createdAt:at,movieId:8001,title:'Clip',description:'About',duration:20,videoKey:`video-${i}`,thumbnailKey:`poster-${i}`})),
  movieRefs:async values=>{ids.push(values);return[{id:8001,title:{uz:'Film'}}];},sign:async key=>{signed.push(key);return 'https://media.example/'+key;}});
 const page=await service({date,kind:'shorts',limit:2});
 assert.equal(page.items.length,2);assert.deepEqual(ids,[[8001]]);assert.deepEqual(signed.sort(),['poster-0','poster-1','video-0','video-1']);
 assert.equal(page.items[0].short.movie.id,8001);assert.equal(JSON.stringify(page.items).includes('videoKey'),false);
});
test('an empty day returns a finished empty page without video signing',async()=>{
 const service=createDailyContentService({movies:async()=>[],shorts:async()=>[],movieRefs:async()=>{throw Error('Unneeded join');},sign:async()=>{throw Error('Unneeded sign');}});
 for(const kind of ['movies','shorts']){const page=await service({date,kind});assert.deepEqual(page.items,[]);assert.equal(page.nextCursor,null);assert.equal(page.hasMore,false);}
});
test('the daily listing route is admin-only and does not dispatch AI work',()=>{
 const registered={};
 const source=readFileSync(new URL('../dist/admin-content/admin-content.routes.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace('export default router;','');
 const deps={Router:()=>({use:fn=>{registered.auth=fn;},get:(path,fn)=>{registered.handler=fn;}}),
  readAdminSession:token=>token==='valid',asyncHandler:fn=>fn,dailyContentService:()=>{throw Error('not called by auth');}};
 new Function(...Object.keys(deps),source)(...Object.values(deps));
 let status=0,next=0;const response={status:n=>{status=n;return response;},json:()=>{}};
 registered.auth({header:()=>undefined},response,()=>next++);assert.equal(status,401);assert.equal(next,0);
 registered.auth({header:()=>'Bearer valid'},response,()=>next++);assert.equal(next,1);
});
