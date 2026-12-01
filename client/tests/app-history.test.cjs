const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file){const m={exports:{}};new Function('exports','module',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(m.exports,m);return m.exports;}
const {installAppHistory,appHistoryDepth,backOrHome}=load('src/utils/app-history.ts');
function history(){const entries=[{__NA:true,tree:'initial'}];let index=0;return{get state(){return entries[index];},pushState(data){entries.splice(++index);entries[index]=data;},replaceState(data){entries[index]=data;},back(){index--;},forward(){index++;}};}
test('direct Telegram launch and external browser history fall back to Home, preserving router state',()=>{
 const h=history(),oldWindow=global.window;global.window={history:h};const cleanup=installAppHistory(h),calls=[];
 try{h.replaceState({__NA:true,tree:'movie'},'', '/movie/8001');assert.equal(appHistoryDepth(h.state),0);assert.equal(h.state.tree,'movie');backOrHome({back:()=>calls.push('back'),replace:path=>calls.push(path)});assert.deepEqual(calls,['/home']);}finally{cleanup();global.window=oldWindow;}
});
test('internal navigation, back/forward and refresh preserve the right depth and unrelated Shorts state',()=>{
 const h=history(),oldWindow=global.window;global.window={history:h};let cleanup=installAppHistory(h);
 try{h.pushState({__NA:true,tree:'shorts'},'', '/shorts/one');h.pushState({__NA:true,tree:'movie'},'', '/movie/8001');assert.equal(appHistoryDepth(h.state),2);
 h.replaceState({...h.state,moviyShorts:{entry:'one',active:'two'}},'');assert.equal(appHistoryDepth(h.state),2);assert.equal(h.state.moviyShorts.active,'two');
 cleanup();cleanup=installAppHistory(h);assert.equal(appHistoryDepth(h.state),2);
 const calls=[];backOrHome({back:()=>{calls.push('back');h.back();},replace:p=>calls.push(p)});assert.equal(appHistoryDepth(h.state),1);h.forward();assert.equal(appHistoryDepth(h.state),2);assert.deepEqual(calls,['back']);
 }finally{cleanup();global.window=oldWindow;}
});
test('nested history adapters do not double count pushes or erase Next.js internals',()=>{
 const h=history(),first=installAppHistory(h),second=installAppHistory(h);
 try{h.pushState({__NA:true,__PRIVATE_NEXTJS_INTERNALS_TREE:{page:'movie'}},'', '/movie/1');assert.equal(appHistoryDepth(h.state),1);assert.equal(h.state.__NA,true);assert.equal(h.state.__PRIVATE_NEXTJS_INTERNALS_TREE.page,'movie');}finally{second();first();}
});
test('native detail also falls back to Home when launched without a previous app screen',()=>{
 const native=load('../clientNative/src/utils/back-or-home.ts');const calls=[];let previous=false;
 const router={canGoBack:()=>previous,back:()=>calls.push('back'),replace:path=>calls.push(path)};
 native.backOrHome(router);previous=true;native.backOrHome(router);assert.deepEqual(calls,['/home','back']);
});
