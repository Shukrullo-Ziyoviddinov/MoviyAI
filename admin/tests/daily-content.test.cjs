const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const moduleObject={exports:{}};
new Function('require','exports','module',ts.transpileModule(fs.readFileSync('src/lib/daily-content.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(name=>name==='./movies'?{apiBaseUrl:'https://api.example.com'}:require(name),moduleObject.exports,moduleObject);
const {todayInTashkent,addedTime,fetchDailyContent}=moduleObject.exports;
test('admin default date and card times use Toshkent rather than the device timezone',()=>{
 assert.equal(todayInTashkent(new Date('2026-12-03T20:00:00Z')),'2026-12-04');
 assert.equal(addedTime('2026-12-03T20:15:00Z'),'01:15');
 assert.equal(addedTime('invalid'),'—');
});
test('date/type/cursor are sent to the admin read-only API instead of loading the full catalogue',async()=>{
 const oldWindow=global.window,oldFetch=global.fetch;let request;
 global.window={localStorage:{getItem:()=> 'test-session'}};
 global.fetch=async(url,init)=>{request={url:new URL(url),init};return{ok:true,json:async()=>({ok:true,data:{kind:'shorts',items:[],hasMore:false,nextCursor:null}})};};
 try{
  const page=await fetchDailyContent('shorts','2026-12-04','Film','next-cursor',new AbortController().signal);
  assert.equal(request.url.pathname,'/api/admin/daily-content');assert.equal(request.url.searchParams.get('date'),'2026-12-04');
  assert.equal(request.url.searchParams.get('kind'),'shorts');assert.equal(request.url.searchParams.get('cursor'),'next-cursor');
  assert.equal(request.init.headers.Authorization,'Bearer test-session');assert.equal(request.init.method,undefined);
  assert.equal(request.init.cache,'no-store');assert.deepEqual(page.items,[]);
 }finally{global.window=oldWindow;global.fetch=oldFetch;}
});
test('expired admin sessions and server failures are surfaced without catalogue fallback',async()=>{
 const oldWindow=global.window,oldFetch=global.fetch;let calls=0;
 global.window={localStorage:{getItem:()=>null}};
 global.fetch=async()=>{calls++;return{ok:false,status:401,json:async()=>({ok:false,error:'Admin hisobiga qayta kiring.'})};};
 try{
  await assert.rejects(()=>fetchDailyContent('movies','2026-12-04','',null,new AbortController().signal));assert.equal(calls,0);
  global.window.localStorage.getItem=()=> 'expired';
  await assert.rejects(()=>fetchDailyContent('movies','2026-12-04','',null,new AbortController().signal),/Admin hisobiga/);assert.equal(calls,1);
 }finally{global.window=oldWindow;global.fetch=oldFetch;}
});
