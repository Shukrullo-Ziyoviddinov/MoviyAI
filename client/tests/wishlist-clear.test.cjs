const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}) {
  const module={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  new Function('require','exports','module',code)(name=>mocks[name]??require(name),module.exports,module);
  return module.exports;
}
test('wishlist invalidation notifies mounted views and unsubscribed views stop receiving updates',()=>{
  const events=load('src/stores/wishlist-events.ts');let calls=0;
  const unsubscribe=events.wishlistSubscribe(()=>calls++);
  assert.equal(events.wishlistSnapshot(),0);events.notifyWishlistCleared();
  assert.equal(events.wishlistSnapshot(),1);assert.equal(calls,1);
  unsubscribe();events.notifyWishlistCleared();assert.equal(calls,1);
});
test('wishlist clear sends authenticated root DELETE and invalidates cached views only on success',async()=>{
  let notified=0,fail=false;const calls=[],original=global.fetch;
  const api=load('src/api/wishlist.ts',{'@/api/client':{apiBaseUrl:'https://api.test',readAuthToken:()=> 'owner-token'},'@/stores/wishlist-events':{notifyWishlistCleared:()=>notified++}});
  global.fetch=async(url,init)=>{calls.push({url,init});return {json:async()=>fail?{ok:false,error:'failed'}:{ok:true,data:{removedCount:21}}};};
  try {
    assert.deepEqual(await api.clearWishlistMovies(),{removedCount:21});
    assert.equal(calls[0].url,'/api/wishlist');assert.equal(calls[0].init.method,'DELETE');
    assert.equal(calls[0].init.headers.get('authorization'),'Bearer owner-token');assert.equal(notified,1);
    assert.ok(calls[0].init.signal instanceof AbortSignal);
    fail=true;await assert.rejects(api.clearWishlistMovies(),/failed/);assert.equal(notified,1);
  } finally {global.fetch=original;}
});
test('Next wishlist proxy permits root DELETE only and forwards owner authentication',async()=>{
  const original=global.fetch,calls=[];
  const route=load('src/app/api/wishlist/[[...path]]/route.ts',{'@/api/client':{apiBaseUrl:'https://api.test'},'next/server':{NextResponse:{json:(data,options)=>({data,status:options.status})}}});
  global.fetch=async(url,init)=>{calls.push({url,init});return {status:200,json:async()=>({ok:true,data:{removedCount:5}})};};
  const request=new Request('https://web.test/api/wishlist',{method:'DELETE',headers:{authorization:'Bearer owner-token'}});
  try {
    assert.equal((await route.DELETE(request,{params:Promise.resolve({})})).status,200);
    assert.equal(calls[0].url,'https://api.test/api/wishlist');assert.equal(calls[0].init.method,'DELETE');
    assert.equal(calls[0].init.headers.get('authorization'),'Bearer owner-token');
    assert.equal((await route.DELETE(request,{params:Promise.resolve({path:['ids']})})).status,404);
    assert.equal(calls.length,1);
  } finally {global.fetch=original;}
});
function nativeStore(overrides={}) {
  let state;const get=()=>state,set=patch=>{state={...state,...(typeof patch==='function'?patch(state):patch)};};
  const api={fetchWishlistIds:async()=>[],fetchWishlistMovies:async()=>[],toggleWishlistMovie:async()=>({saved:true}),clearWishlistMovies:async()=>({removedCount:2}),...overrides};
  const {useWishlistStore:store}=load('../clientNative/src/stores/useWishlistStore.ts',{'@/src/api/wishlist':api,zustand:{create:init=>{state=init(set,get);const store=select=>select(state);store.getState=get;store.setState=set;return store;}}});
  store.setState({movieIds:[1,2],movies:[{id:1},{id:2}],loaded:true});return store;
}
test('native wishlist clear removes IDs and cached cards together, and failed clear preserves them',async()=>{
  let fail=true;const store=nativeStore({clearWishlistMovies:async()=>{if(fail)throw Error('offline');return {removedCount:2};}});
  await assert.rejects(store.getState().clearAll(),/offline/);assert.deepEqual(store.getState().movieIds,[1,2]);assert.equal(store.getState().clearing,false);
  fail=false;await store.getState().clearAll();assert.deepEqual(store.getState().movieIds,[]);assert.deepEqual(store.getState().movies,[]);assert.equal(store.getState().loaded,true);
});
test('old native load and toggle responses cannot restore movies after clear-all',async()=>{
  let resolveLoad,resolveToggle;
  const store=nativeStore({fetchWishlistIds:()=>new Promise(resolve=>{resolveLoad=resolve;}),toggleWishlistMovie:()=>new Promise(resolve=>{resolveToggle=resolve;})});
  const loading=store.getState().loadIds(true),toggle=store.getState().toggle(3);
  await store.getState().clearAll();resolveLoad([1,2]);resolveToggle({saved:true,movieId:3});await Promise.all([loading,toggle]);
  assert.deepEqual(store.getState().movieIds,[]);assert.deepEqual(store.getState().movies,[]);assert.equal(store.getState().loading,false);
});
test('an old account clear response cannot erase a newly loaded account wishlist',async()=>{
  let finish;
  const store=nativeStore({clearWishlistMovies:()=>new Promise(resolve=>{finish=resolve;})});
  const clearing=store.getState().clearAll();
  store.getState().clear();store.setState({movieIds:[99],movies:[{id:99}],loaded:true});
  finish({removedCount:2});await clearing;
  assert.deepEqual(store.getState().movieIds,[99]);assert.equal(store.getState().clearing,false);
});
test('all data-management modals have separate title/body and No then Yes actions',()=>{
  const react={useRef:()=>({current:null}),useId:()=> 'id',useEffect(){}};
  const props={title:'Saved movies',message:'Only wishlist is cleared.',busy:false,onCancel(){},onConfirm(){}};
  const {DataManageConfirmModal}=load('src/components/settings/DataManageConfirmModal.tsx',{react,'@/components/theme/theme-state':{useTheme:()=>({colors:{}})},'@/i18n/useT':{useT:()=>key=>key}});
  const tree=DataManageConfirmModal(props);
  const children=tree.props.children.filter(Boolean);
  assert.equal(children[0].type,'h2');assert.equal(children[0].props.children,props.title);
  assert.equal(children[1].type,'p');assert.equal(children[1].props.children,props.message);
  const buttons=children.at(-1).props.children;
  assert.equal(buttons[0].props.children,'common.no');assert.equal(buttons[1].props.children,'common.yes');
  assert.equal(buttons[0].props.onClick,props.onCancel);assert.equal(buttons[1].props.onClick,props.onConfirm);
});
test('native data-management modal uses the same heading/body and blocks dismissal while clearing',()=>{
  let cancelled=0;
  const {DataManageConfirmModal}=load('../clientNative/components/settings/DataManageConfirmModal.tsx',{
    'react-native':{Modal:'modal',Pressable:'button',Text:'text',View:'view'},
    'react-i18next':{useTranslation:()=>({t:key=>key})},'@/src/stores/useThemeStore':{useTheme:()=>({colors:{}})},
  });
  const tree=DataManageConfirmModal({title:'Saved movies',message:'Wishlist only.',busy:true,onCancel:()=>cancelled++,onConfirm(){}});
  tree.props.onRequestClose();assert.equal(cancelled,0);
  const card=tree.props.children.props.children[1],children=card.props.children.filter(Boolean);
  assert.equal(children[0].props.children,'Saved movies');assert.equal(children[1].props.children,'Wishlist only.');
  const buttons=children.at(-1).props.children;
  assert.equal(buttons[0].props.children.props.children,'common.no');assert.equal(buttons[1].props.children.props.children,'common.loading');
  assert.equal(buttons[0].props.disabled,true);assert.equal(buttons[1].props.disabled,true);
});
test('web modal padding does not dismiss it; outside click dismisses only when not busy',()=>{
  const react={useRef:()=>({current:null}),useId:()=> 'id',useEffect(){}};
  const {DataManageConfirmModal}=load('src/components/settings/DataManageConfirmModal.tsx',{react,'@/components/theme/theme-state':{useTheme:()=>({colors:{}})},'@/i18n/useT':{useT:()=>key=>key}});
  let cancelled=0;const props={title:'Saved movies',message:'Wishlist only.',busy:false,onCancel:()=>cancelled++,onConfirm(){}};
  const target={getBoundingClientRect:()=>({left:100,top:100,right:550,bottom:350})};
  const event=(x,y)=>({target,currentTarget:target,clientX:x,clientY:y});
  const dialog=DataManageConfirmModal(props);
  dialog.props.onClick(event(110,110));assert.equal(cancelled,0);
  dialog.props.onClick(event(20,20));assert.equal(cancelled,1);
  DataManageConfirmModal({...props,busy:true}).props.onClick(event(20,20));assert.equal(cancelled,1);
});
