const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm');
function load(file,mocks={}){const m={exports:{}};new Function('require','exports','module',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),m.exports,m);return m.exports;}
const {shortsVideoHtml}=load('components/shorts/shorts-video-html.ts');
test('video page seeks without resuming manual pause and applies mute independently',async()=>{
 const handlers={},messages=[];let played=0;
 const video={currentTime:0,duration:90,paused:true,readyState:4,addEventListener(n,fn){handlers[n]=fn;},play(){played++;this.paused=false;return Promise.resolve();},pause(){this.paused=true;handlers.pause?.();}};
 const window={__shortMuted:true,ReactNativeWebView:{postMessage:s=>messages.push(JSON.parse(s))}};
 const html=shortsVideoHtml('https://r2.example/video.mp4',false,14,true);
 vm.runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)[1],{window,document:{getElementById:()=>video},setInterval(){},Date,Number,JSON});
 handlers.loadedmetadata();assert.equal(video.currentTime,14);assert.equal(played,0);assert.equal(video.muted,true);
 window.shortControl('seek',50);assert.equal(video.currentTime,50);assert.equal(video.paused,true);
 window.shortControl('toggle');assert.equal(played,1);window.shortControl('pause');assert.equal(video.paused,true);
 window.shortControl('mute',false);assert.equal(video.muted,false);assert.ok(messages.every(v=>Number.isFinite(v.time)));
 assert.throws(()=>shortsVideoHtml('javascript:alert(1)',false));assert.equal(shortsVideoHtml('https://example.com/</script>',false).match(/<\/script>/g).length,1);
});
test('native actions use individual Short IDs, movie IDs and the system share sheet',async()=>{
 const state=[],refs=[];let index=0,refIndex=0;const calls=[];
 const react={useEffect(){},useRef:v=>refs[refIndex++]??={current:v},useState:v=>{const i=index++;if(!(i in state))state[i]=v;return[state[i],v=>{state[i]=v;}];}};
 const auth={token:'jwt',requireAuth:()=>true},wishlist={movieIds:[],loadIds(){},setSaved:async(...v)=>calls.push(['save',...v])};
 const {ShortActions}=load('components/shorts/ShortActions.tsx',{'react':react,'react-native':{Alert:{alert(){}},Platform:{OS:'android'},Pressable:'button',Text:'text',View:'view',Share:{share:async v=>calls.push(['share',v])}},'react-i18next':{useTranslation:()=>({t:k=>k})},'react-native-svg':{__esModule:true,default:'svg',Path:'path'},'@/components/icons':{BookmarkIcon:'bookmark',SendIcon:'send'},'@/src/api/shorts':{nativeShortShare:id=>`https://www.moviyai.uz/shorts/${id}`,setShortLike:async(...v)=>{calls.push(['like',...v]);return{liked:true,likeCount:3};}},'@/src/stores/useAuthStore':{useAuthStore:fn=>fn(auth)},'@/src/stores/useWishlistStore':{useWishlistStore:fn=>fn(wishlist)}});
 const tree=ShortActions({item:{id:'a'.repeat(24),movieId:42,title:'Film',likeCount:2}}),children=tree.props.children;
 children[0].props.children[0].props.onPress();children[0].props.children[0].props.onPress();children[1].props.onPress();children[2].props.onPress();await new Promise(setImmediate);
 assert.deepEqual(calls[0],['like','a'.repeat(24),true]);assert.deepEqual(calls[1],['save',42,true]);assert.ok(calls[2][1].message.endsWith('/shorts/'+ 'a'.repeat(24)));assert.equal(calls.filter(c=>c[0]==='like').length,1);
});
test('feed merges cursor pages without duplicate clips or concurrent requests',async()=>{
 const {createShortsFeed}=load('components/shorts/shorts-feed.ts');let resolve,calls=0;
 const feed=createShortsFeed(async params=>{calls++;if(!params.cursor)return{items:[{id:'b'}],hasMore:true,hasPrevious:false,nextCursor:'b',previousCursor:null};return new Promise(r=>resolve=r);});
 await feed.load();const next=feed.load('next');void feed.load('next');assert.equal(calls,2);resolve({items:[{id:'b'},{id:'a'}],hasMore:false,hasPrevious:true,nextCursor:null,previousCursor:'b'});await next;assert.deepEqual(feed.getSnapshot().items.map(v=>v.id),['b','a']);await feed.load('next');assert.equal(calls,2);
});

test('API pages are bounded; likes use Short IDs and wishlist writes use idempotent movie IDs',async()=>{
 const calls=[],id='b'.repeat(24),api={get:async(url,options)=>{calls.push(['GET',url,options]);return{data:{ok:true,data:{items:[]}}};},put:async(url,body)=>{calls.push(['PUT',url,body]);return{data:{ok:true,data:url.startsWith('/api/wishlist')?{movieId:42,saved:true}:{shortId:id,liked:true,likeCount:4}}};}};
 const shorts=load('src/api/shorts.ts',{'./client':{api}}),wishlist=load('src/api/wishlist.ts',{'@/src/api/client':{api}});
 await shorts.fetchShorts({});await shorts.fetchShorts({limit:'7'});await shorts.setShortLike(id,true);await wishlist.setWishlistMovie(42,true);
 assert.equal(calls[0][2].params.limit,'12');assert.equal(calls[1][2].params.limit,'7');assert.deepEqual(calls[2],['PUT',`/api/shorts/${id}/like`,{liked:true}]);assert.deepEqual(calls[3],['PUT','/api/wishlist/42',{saved:true}]);
 assert.equal(shorts.nativeShortShare(id),`https://www.moviyai.uz/shorts/${id}`);assert.throws(()=>shorts.nativeShortShare('../bad'));
});

test('suspension before metadata blocks autoplay; resume preserves an explicit user pause',()=>{
 const handlers={},messages=[];let plays=0;
 const video={currentTime:0,duration:60,paused:true,readyState:1,addEventListener(n,fn){handlers[n]=fn;},play(){plays++;this.paused=false;return Promise.resolve();},pause(){this.paused=true;handlers.pause?.();}};
 const window={ReactNativeWebView:{postMessage:s=>messages.push(JSON.parse(s))}};
 vm.runInNewContext(shortsVideoHtml('https://r2.example/video.mp4',false).match(/<script>([\s\S]*)<\/script>/)[1],{window,document:{getElementById:()=>video},setInterval(){},Date,Number,JSON});
 window.shortControl('suspend');handlers.loadedmetadata();handlers.canplay();assert.equal(plays,0);assert.equal(messages.at(-1).paused,false);
 window.shortControl('resume');assert.equal(plays,1);window.shortControl('toggle');assert.equal(video.paused,true);
 window.shortControl('suspend');window.shortControl('resume');assert.equal(plays,1);assert.equal(messages.at(-1).paused,true);
});
test('late wishlist reads preserve newer save/remove actions and other existing saved films',async()=>{
 let state,finish;const create=fn=>{const set=patch=>{state={...state,...(typeof patch==='function'?patch(state):patch)};};state=fn(set,()=>state);return{getState:()=>state};};
 const {useWishlistStore:store}=load('src/stores/useWishlistStore.ts',{'zustand':{create},'@/src/api/wishlist':{fetchWishlistIds:()=>new Promise(r=>finish=r),setWishlistMovie:async(movieId,saved)=>({movieId,saved})}});
 const first=store.getState().loadIds(true);await store.getState().setSaved(42,true);finish([7]);await first;
 assert.deepEqual(store.getState().movieIds,[7,42]);
 const second=store.getState().loadIds(true);await store.getState().setSaved(42,false);finish([7,42]);await second;assert.deepEqual(store.getState().movieIds,[7]);
 const oldAccount=store.getState().loadIds(true);store.getState().clear();finish([999]);await oldAccount;assert.deepEqual(store.getState().movieIds,[]);
});
