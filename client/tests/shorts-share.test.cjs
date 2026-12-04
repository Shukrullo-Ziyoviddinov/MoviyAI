const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const m={exports:{}};new Function('require','exports','module',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),m.exports,m);return m.exports;}
const helper=load('src/utils/shorts-share.ts'),{shortShareUrl,shortLaunchId}=helper,id='a'.repeat(24);
test('web links target only the selected Short',()=>assert.equal(shortShareUrl(id,'https://www.moviyai.uz'),`https://www.moviyai.uz/shorts/${id}`));
test('Telegram links launch the Main Mini App with the selected Short',()=>assert.equal(shortShareUrl(id,'https://www.moviyai.uz','MoviyTestBot'),`https://t.me/MoviyTestBot?startapp=short_${id}`));
test('launch accepts only short IDs inside Telegram',()=>{assert.equal(shortLaunchId(`start_param=short_${id}`,''),id);assert.equal(shortLaunchId('auth_date=123',`?tgWebAppStartParam=short_${id}`),id);assert.equal(shortLaunchId('',`?tgWebAppStartParam=short_${id}`),'');assert.equal(shortLaunchId('start_param=https://evil.example',''),'');assert.throws(()=>shortShareUrl('../movie','https://example.com'));assert.throws(()=>shortShareUrl(id,'https://example.com','bad/path'));});
const contentHelper=load('src/utils/content-share.ts',{'./shorts-share':helper});
test('device share is immediate, cancel does not copy; unsupported sharing copies the link',async()=>{
 const oldWindow=global.window,oldNavigator=Object.getOwnPropertyDescriptor(global,'navigator');
 global.window={location:{origin:'https://example.com'}};
 let copied=0,shared=0;
 const nav={share:async data=>{shared++;assert.equal(data.url,`https://example.com/shorts/${id}`);throw Object.assign(Error('cancel'),{name:'AbortError'});},clipboard:{writeText:async()=>{copied++;}}};
 Object.defineProperty(global,'navigator',{configurable:true,value:nav});
 const {ContentShareButton}=load('src/components/common/ContentShareButton.tsx',{'react':{useEffect(){},useRef:v=>({current:v}),useState:v=>[v,()=>{}]},'@/api/client':{apiFetch:async()=>({username:'MoviyTestBot'})},'@/components/icons':{SendIcon:'send'},'@/i18n/useT':{useT:()=>k=>k},'@/utils/content-share':contentHelper});
 try{
  const click=()=>ContentShareButton({kind:'short',id,title:'Movie',children:'icon'}).props.children[0].props.onClick();
  click();assert.equal(shared,1);await new Promise(setImmediate);assert.equal(copied,0);
  nav.share=undefined;click();await new Promise(setImmediate);assert.equal(copied,1);
  let opened='';global.window.Telegram={WebApp:{initData:'auth_date=123',openTelegramLink:url=>{opened=url;}}};
  click();await new Promise(setImmediate);assert.equal(copied,1);
  const target=new URL(opened);assert.equal(target.origin,'https://t.me');assert.equal(target.pathname,'/share/url');assert.equal(target.searchParams.get('url'),`https://t.me/MoviyTestBot?startapp=short_${id}`);
 }finally{global.window=oldWindow;if(oldNavigator)Object.defineProperty(global,'navigator',oldNavigator);else delete global.navigator;}
});

test('movie sharing uses its numeric ID and Telegram launch opens the exact detail page',()=>{
 assert.equal(contentHelper.contentShareUrl('movie',8001,'https://www.moviyai.uz'),'https://www.moviyai.uz/movie/8001');
 assert.equal(contentHelper.contentShareUrl('movie',8001,'https://www.moviyai.uz','MoviyTestBot'),'https://t.me/MoviyTestBot?startapp=movie_8001');
 assert.equal(contentHelper.contentLaunchPath('start_param=movie_8001',''),'/movie/8001');
 assert.equal(contentHelper.contentLaunchPath('auth_date=123','?tgWebAppStartParam=movie_8001'),'/movie/8001');
 assert.equal(contentHelper.contentLaunchPath('start_param=short_'+id,''),'/shorts/'+id);
 for(const invalid of ['movie_0','movie_01','movie_-1','movie_1.5','movie_9007199254740992','https://evil.example'])assert.equal(contentHelper.contentLaunchPath('start_param='+encodeURIComponent(invalid),''),'');
 assert.equal(contentHelper.contentLaunchPath('','?tgWebAppStartParam=movie_8001'),'');
 assert.throws(()=>contentHelper.contentShareUrl('movie','../1','https://example.com'));
});

test('Telegram movie sharing opens the Telegram recipient dialog even when navigator.share exists',async()=>{
 const oldWindow=global.window,oldNavigator=Object.getOwnPropertyDescriptor(global,'navigator');let opened='',deviceShares=0;
 global.window={location:{origin:'https://www.moviyai.uz'},Telegram:{WebApp:{initData:'auth_date=123',openTelegramLink:url=>opened=url}}};
 Object.defineProperty(global,'navigator',{configurable:true,value:{share:async()=>{deviceShares++;}}});
 const {ContentShareButton}=load('src/components/common/ContentShareButton.tsx',{'react':{useEffect(){},useRef:v=>({current:v}),useState:v=>[v,()=>{}]},'@/api/client':{apiFetch:async()=>({username:'MoviyTestBot'})},'@/i18n/useT':{useT:()=>k=>k},'@/utils/content-share':contentHelper});
 try{ContentShareButton({kind:'movie',id:8001,title:'Film',children:'icon'}).props.children[0].props.onClick();await new Promise(setImmediate);assert.equal(deviceShares,0);const url=new URL(opened);assert.equal(url.pathname,'/share/url');assert.equal(url.searchParams.get('url'),'https://t.me/MoviyTestBot?startapp=movie_8001');assert.equal(url.searchParams.get('text'),'Film');}finally{global.window=oldWindow;if(oldNavigator)Object.defineProperty(global,'navigator',oldNavigator);else delete global.navigator;}
});

test('shared bot results launch an isolated read-only result route, never the owner conversation',()=>{
 const token='b'.repeat(64);
 assert.equal(contentHelper.contentLaunchPath('start_param=result_'+token,''),'/telegram/shared/'+token);
 assert.equal(contentHelper.contentLaunchPath('auth_date=123','?tgWebAppStartParam=result_'+token),'/telegram/shared/'+token);
 for(const bad of ['result_abc','result_'+token+'/../private','result_'+token+'x'])assert.equal(contentHelper.contentLaunchPath('start_param='+encodeURIComponent(bad),''),'');
 assert.equal(contentHelper.contentLaunchPath('','?tgWebAppStartParam=result_'+token),'');
});
