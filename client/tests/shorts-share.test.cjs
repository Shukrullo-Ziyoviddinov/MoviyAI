const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const m={exports:{}};new Function('require','exports','module',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),m.exports,m);return m.exports;}
const helper=load('src/utils/shorts-share.ts'),{shortShareUrl,shortLaunchId}=helper,id='a'.repeat(24);
test('web links target only the selected Short',()=>assert.equal(shortShareUrl(id,'https://www.moviyai.uz'),`https://www.moviyai.uz/shorts/${id}`));
test('Telegram links launch the Main Mini App with the selected Short',()=>assert.equal(shortShareUrl(id,'https://www.moviyai.uz','MoviyTestBot'),`https://t.me/MoviyTestBot?startapp=short_${id}`));
test('launch accepts only short IDs inside Telegram',()=>{assert.equal(shortLaunchId(`start_param=short_${id}`,''),id);assert.equal(shortLaunchId('auth_date=123',`?tgWebAppStartParam=short_${id}`),id);assert.equal(shortLaunchId('',`?tgWebAppStartParam=short_${id}`),'');assert.equal(shortLaunchId('start_param=https://evil.example',''),'');assert.throws(()=>shortShareUrl('../movie','https://example.com'));assert.throws(()=>shortShareUrl(id,'https://example.com','bad/path'));});
test('device share is immediate, cancel does not copy; unsupported sharing copies the link',async()=>{
 const oldWindow=global.window,oldNavigator=Object.getOwnPropertyDescriptor(global,'navigator');
 global.window={location:{origin:'https://example.com'}};
 let copied=0,shared=0;
 const nav={share:async data=>{shared++;assert.equal(data.url,`https://example.com/shorts/${id}`);throw Object.assign(Error('cancel'),{name:'AbortError'});},clipboard:{writeText:async()=>{copied++;}}};
 Object.defineProperty(global,'navigator',{configurable:true,value:nav});
 const {ShortShareButton}=load('src/components/shorts/ShortShareButton.tsx',{'react':{useEffect(){},useState:v=>[v,()=>{}]},'@/api/client':{apiFetch:async()=>({username:'MoviyTestBot'})},'@/components/icons':{SendIcon:'send'},'@/i18n/useT':{useT:()=>k=>k},'@/utils/shorts-share':helper});
 try{
  const click=()=>ShortShareButton({id,title:'Movie'}).props.children[0].props.onClick();
  click();assert.equal(shared,1);await new Promise(setImmediate);assert.equal(copied,0);
  nav.share=undefined;click();await new Promise(setImmediate);assert.equal(copied,1);
  let opened='';global.window.Telegram={WebApp:{initData:'auth_date=123',openTelegramLink:url=>{opened=url;}}};
  click();await new Promise(setImmediate);assert.equal(copied,1);
  const target=new URL(opened);assert.equal(target.origin,'https://t.me');assert.equal(target.pathname,'/share/url');assert.equal(target.searchParams.get('url'),`https://t.me/MoviyTestBot?startapp=short_${id}`);
 }finally{global.window=oldWindow;if(oldNavigator)Object.defineProperty(global,'navigator',oldNavigator);else delete global.navigator;}
});
