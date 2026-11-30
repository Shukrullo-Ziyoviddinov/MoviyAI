const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const module={exports:{}};new Function('require','exports','module',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),module.exports,module);return module.exports;}
function find(tree,predicate){if(!tree||typeof tree!=='object')return null;if(predicate(tree))return tree;for(const child of [tree.props?.children].flat(Infinity)){const item=find(child,predicate);if(item)return item;}return null;}
test('bookmark loads saved movie IDs, is active for an existing movie and sends only its movie ID',async()=>{
 const oldWindow=global.window;global.window={addEventListener(){},removeEventListener(){}};
 const state=[],refs=[],effects=[],calls=[];let si=0,ri=0,allow=false,finish,rejectWrite;
 const react={useState(initial){const i=si++;if(!(i in state))state[i]=initial;return[state[i],next=>{state[i]=typeof next==='function'?next(state[i]):next;}];},useRef(value){return refs[ri++]??={current:value};},useEffect:fn=>effects.push(fn)};
 const {ShortWishlistButton}=load('src/components/shorts/ShortWishlistButton.tsx',{'react':react,'@/api/wishlist':{fetchWishlistIds:async()=>[42],setWishlistMovie:(movieId,saved)=>{calls.push({movieId,saved});return new Promise((resolve,reject)=>{finish=resolve;rejectWrite=reject;});}},'@/components/auth/auth-state':{useAuth:()=>({token:'session',requireAuth:()=>allow})},'@/components/icons':{BookmarkIcon:'bookmark'},'@/hooks/useWishlistRevision':{useWishlistRevision:()=>0},'@/i18n/useT':{useT:()=>key=>key}});
 const render=()=>{si=ri=0;return ShortWishlistButton({movieId:42});};let cleanups=[];
 try{
  render();cleanups=effects.slice(0,2).map(effect=>effect());await new Promise(resolve=>setImmediate(resolve));
  let tree=render();assert.equal(find(tree,node=>node.type==='bookmark').props.filled,true);
  assert.equal(find(tree,node=>node.type==='bookmark').props.color,'#1e4fd6');
  find(tree,node=>node.type==='button').props.onClick();assert.equal(calls.length,0);allow=true;
  let button=find(tree,node=>node.type==='button');button.props.onClick();button.props.onClick();assert.deepEqual(calls,[{movieId:42,saved:false}]);
  assert.equal(find(render(),node=>node.type==='bookmark').props.filled,false);
  finish({movieId:42,saved:false});await new Promise(resolve=>setImmediate(resolve));assert.equal(find(render(),node=>node.type==='bookmark').props.filled,false);
  find(render(),node=>node.type==='button').props.onClick();assert.equal(find(render(),node=>node.type==='bookmark').props.color,'#1e4fd6');
  rejectWrite(Error('server unavailable'));await new Promise(resolve=>setImmediate(resolve));tree=render();assert.equal(find(tree,node=>node.type==='bookmark').props.filled,false);assert.ok(find(tree,node=>node.props?.role==='alert'));
 }finally{cleanups.forEach(cleanup=>cleanup?.());global.window=oldWindow;}
});
test('wishlist save uses authenticated PUT with a numeric movie ID, publishes an update and keeps the request alive',async()=>{
 const original=global.fetch,calls=[];let changes=0;
 global.fetch=async(url,init)=>{calls.push({url,init});return {json:async()=>({ok:true,data:{movieId:42,saved:true}})};};
 try{
  const api=load('src/api/wishlist.ts',{'@/api/client':{readAuthToken:()=> 'token'},'@/stores/wishlist-events':{notifyWishlistChanged:()=>changes++}});
  await api.setWishlistMovie(42,true);assert.equal(calls[0].url,'/api/wishlist/42');assert.equal(calls[0].init.method,'PUT');assert.equal(calls[0].init.keepalive,true);assert.equal(calls[0].init.headers.get('authorization'),'Bearer token');assert.deepEqual(JSON.parse(calls[0].init.body),{saved:true});assert.equal(changes,1);
  await assert.rejects(api.setWishlistMovie('shorts-id',true));assert.equal(calls.length,1);
 }finally{global.fetch=original;}
});
test('Next wishlist proxy forwards numeric movie saves and rejects other PUT paths',async()=>{
 const original=global.fetch,calls=[];
 global.fetch=async(url,init)=>{calls.push({url,init});return {status:200,json:async()=>({ok:true,data:{movieId:42,saved:true}})};};
 const route=load('src/app/api/wishlist/[[...path]]/route.ts',{'@/api/client':{apiBaseUrl:'https://api.example'},'next/server':{NextResponse:{json:(body,options)=>({body,status:options.status})}}});
 const request=()=>new Request('https://web.example/api/wishlist/42',{method:'PUT',headers:{Authorization:'Bearer token','Content-Type':'application/json'},body:JSON.stringify({saved:true})});
 try{
  assert.equal((await route.PUT(request(),{params:Promise.resolve({path:['42']})})).status,200);assert.equal(calls[0].url,'https://api.example/api/wishlist/42');assert.equal(calls[0].init.headers.get('Authorization'),'Bearer token');assert.deepEqual(JSON.parse(calls[0].init.body),{saved:true});
  for(const path of [[],['ids'],['toggle'],['42','other']])assert.equal((await route.PUT(request(),{params:Promise.resolve({path})})).status,404);
  assert.equal(calls.length,1);
 }finally{global.fetch=original;}
});
