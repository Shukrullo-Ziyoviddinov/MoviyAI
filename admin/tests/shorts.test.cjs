const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const module={exports:{}};new Function('require','exports','module',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),module.exports,module);return module.exports;}

test('movie picker loads all catalogue cards when blank and searches names or an exact ID',async()=>{
 const oldFetch=global.fetch,calls=[],movie={id:42,title:{uz:'Film'}};
 global.fetch=async url=>{calls.push(url);return {ok:true,status:200,json:async()=>({ok:true,data:url.endsWith('/api/movies')?[movie]:url.endsWith('/42')?movie:{items:[movie]}})};};
 try{
  const api=load('src/lib/shorts.ts',{'./movies':{apiBaseUrl:'https://api.example'}}),signal=new AbortController().signal;
  assert.deepEqual(await api.searchShortMovies('',signal),[movie]);assert.equal(calls[0],'https://api.example/api/movies');
  assert.deepEqual(await api.searchShortMovies('Film',signal),[movie]);assert.equal(calls[1],'https://api.example/api/catalog-search?q=Film');
  assert.deepEqual(await api.searchShortMovies('42',signal),[movie]);assert.equal(calls[2],'https://api.example/api/movies/42');
 }finally{global.fetch=oldFetch;}
});

test('manual Shorts upload goes directly to the signed R2 URL without leaking the admin token',async()=>{
 const oldWindow=global.window,oldFetch=global.fetch,calls=[];
 global.window={localStorage:{getItem:()=> 'admin-token'}};
 global.fetch=async(url,init)=>{calls.push({url,init});return {ok:true,status:200,json:async()=>({ok:true,data:{id:'upload',url:'https://r2.example/upload'}})};};
 try {
  const api=load('src/lib/shorts.ts',{'./movies':{apiBaseUrl:'https://api.example'}});
  const reservation=await api.reserveShortUpload({title:'Clip',description:'',movieId:42,size:10,type:'video/mp4'});
  await api.putShortVideo(reservation.url,{type:'video/mp4'});
  await api.finishShortUpload(reservation.id);
  assert.equal(calls[0].init.headers.get('Authorization'),'Bearer admin-token');
  assert.equal(calls[1].url,'https://r2.example/upload');assert.equal(calls[1].init.headers.Authorization,undefined);
  assert.equal(calls[1].init.method,'PUT');assert.equal(calls[2].url,'https://api.example/api/admin/shorts/uploads/upload/complete');
 } finally {global.window=oldWindow;global.fetch=oldFetch;}
});

test('admin API sends a session token and a narrow PATCH body; deletion uses the Shorts endpoint',async()=>{
 const oldWindow=global.window,oldFetch=global.fetch,calls=[];
 global.window={localStorage:{getItem:()=> 'test-admin-session'}};
 global.fetch=async(url,init)=>{calls.push({url,init});return{ok:true,status:200,json:async()=>({ok:true,data:{id:'short'}})};};
 try{
  const api=load('src/lib/shorts.ts',{'./movies':{apiBaseUrl:'https://api.example'}});
  await api.updateAdminShort('short',{title:'Name',description:'About',movieId:42});
  assert.equal(calls[0].url,'https://api.example/api/admin/shorts/short');assert.equal(calls[0].init.method,'PATCH');
  assert.equal(calls[0].init.headers.get('Authorization'),'Bearer test-admin-session');
  assert.deepEqual(JSON.parse(calls[0].init.body),{title:'Name',description:'About',movieId:42});
  await api.deleteAdminShort('short');assert.equal(calls[1].init.method,'DELETE');
 }finally{global.window=oldWindow;global.fetch=oldFetch;}
});

test('missing admin session never sends a mutation',async()=>{
 const oldWindow=global.window,oldFetch=global.fetch;let calls=0;
 global.window={localStorage:{getItem:()=>null}};global.fetch=async()=>{calls++;};
 try{const api=load('src/lib/shorts.ts',{'./movies':{apiBaseUrl:'https://api.example'}});await assert.rejects(api.deleteAdminShort('short'));assert.equal(calls,0);}
 finally{global.window=oldWindow;global.fetch=oldFetch;}
});

test('trash opens confirmation; only confirming deletes, and repeated confirmation coalesces',async()=>{
 const state=[],refs=[];let si=0,ri=0,resolve,calls=0,deleted=null;
 const react={useState(value){const index=si++;if(!(index in state))state[index]=value;return[state[index],next=>{state[index]=typeof next==='function'?next(state[index]):next;}];},useRef(value){return refs[ri++]??={current:value};}};
 const {ShortActions}=load('src/components/shorts/ShortActions.tsx',{'react':react,'@/components/MiniModal':{MiniModal:'mini'},'./EditShortModal':{EditShortModal:'edit'},'@/lib/shorts':{deleteAdminShort:()=>{calls++;return new Promise(done=>{resolve=done;});}}});
 const render=()=>{si=ri=0;return ShortActions({short:{id:'s',title:'Film'},onSaved(){},onDeleted:id=>{deleted=id;}});};
 let tree=render();tree.props.children[0].props.children[1].props.onClick();tree=render();
 assert.equal(tree.props.children[1].props.open,true);assert.equal(calls,0);
 tree.props.children[1].props.onClose();tree=render();assert.equal(tree.props.children[1].props.open,false);assert.equal(calls,0);
 tree.props.children[0].props.children[1].props.onClick();tree=render();
 tree.props.children[1].props.onConfirm();tree.props.children[1].props.onConfirm();assert.equal(calls,1);
 resolve({id:'s'});await new Promise(done=>setImmediate(done));assert.equal(deleted,'s');
});

test('video retry restarts the failed media element even when signing returns the same URL',async()=>{
 const state=[],refs=[];let si=0,ri=0,calls=0;
 const react={useState(value){const index=si++;if(!(index in state))state[index]=value;return[state[index],next=>{state[index]=typeof next==='function'?next(state[index]):next;}];},useRef(value){return refs[ri++]??={current:value};}};
 const short={id:'s',videoUrl:'https://media.example/video',thumbnailUrl:'https://media.example/poster'};
 const {ShortVideoPreview}=load('src/components/shorts/ShortVideoPreview.tsx',{'react':react,'@/lib/shorts':{refreshShortPreview:async()=>{calls++;return short;}}});
 const render=()=>{si=ri=0;return ShortVideoPreview({short});};
 let tree=render(),firstKey=tree.props.children[0].key;
 tree.props.children[0].props.onError();tree=render();
 tree.props.children[1].props.children[1].props.onClick();await new Promise(done=>setImmediate(done));tree=render();
 assert.equal(calls,1);assert.equal(tree.props.children[0].props.src,short.videoUrl);
 assert.notEqual(tree.props.children[0].key,firstKey);assert.equal(tree.props.children[1],false);
});
