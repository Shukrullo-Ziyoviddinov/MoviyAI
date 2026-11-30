const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript');
function load(file,mocks={}) { const module = { exports: {} }; new Function('require','exports', 'module', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX } }).outputText)(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),module.exports, module); return module.exports; }
const { createShortsGesture } = load('src/components/shorts/shorts-gesture.ts');
const { createShortsFeed } = load('src/components/shorts/shorts-feed.ts');
const { createShortsDrag } = load('src/components/shorts/shorts-drag.ts');
const {fitShortDescription}=load('src/components/shorts/shorts-description.ts');
const shortsReturn=load('src/components/shorts/shorts-return.ts');

test('Home requests only the newest seven Shorts from the existing server feed',async()=>{
 const oldFetch=global.fetch,calls=[];
 global.fetch=async url=>{calls.push(String(url));return {ok:true,json:async()=>({ok:true,data:{items:[{id:'newest'},{id:'older'}]}})};};
 try{
  const api=load('src/api/shorts.ts',{'./client':{apiBaseUrl:'https://api.example'}});
  assert.deepEqual(await api.fetchLatestShorts(),[{id:'newest'},{id:'older'}]);
  assert.equal(calls[0],'https://api.example/api/shorts?limit=7');
 }finally{global.fetch=oldFetch;}
});

test('Home Shorts uses the same width/height classes as movie cards and links to its player',()=>{
 const {HomeShortsRow}=load('src/components/home/HomeShortsRow.tsx',{'react':{useEffect(){},useState:value=>[value,()=>{}]},'next/link':{default:'link'},'@/api/shorts':{},'@/components/shorts/ShortThumbnail':{ShortThumbnail:'thumbnail'},'@/components/common/HorizontalScroll':{HorizontalScroll:'scroll'},'./MovieCard':{movieCardWidth:'movie-width',moviePosterHeight:'movie-height',MovieCardSkeleton:'bone'},'@/components/icons':{ChevronRightIcon:'arrow',PlayIcon:'play'},'@/components/theme/theme-state':{useTheme:()=>({colors:{}})},'@/i18n/useT':{useT:()=>key=>key}});
 const tree=HomeShortsRow({initialItems:[{id:'newest',title:'Clip',thumbnailUrl:'poster'}]});
 assert.equal(tree.props.children[0].props.children.props.href,'/shorts');
 const card=tree.props.children[1].props.children[0][0];assert.equal(card.props.href,'/shorts/newest?from=home');assert.ok(card.props.className.includes('movie-width'));assert.ok(card.props.children[0].props.className.includes('movie-height'));
});

test('returning from a movie restores the active clip on its own history entry without adding back steps',()=>{
 const entry='a'.repeat(24),active='b'.repeat(24),oldWindow=global.window;
 const originalState={__NA:true,tree:{route:'shorts'},idx:5};let replaces=0;
 global.window={location:{pathname:`/shorts/${entry}`},history:{state:originalState,replaceState(state){this.state=state;replaces++;}}};
 try{
  shortsReturn.rememberShortsReturn(entry,active);
  assert.equal(shortsReturn.readShortsReturn(entry),active);assert.equal(window.history.state.idx,5);assert.deepEqual(window.history.state.tree,originalState.tree);
  assert.equal(shortsReturn.readShortsReturn('c'.repeat(24)),'c'.repeat(24));
  shortsReturn.rememberShortsReturn(entry,active);assert.equal(replaces,1);
  window.location.pathname='/movie/42';shortsReturn.rememberShortsReturn(entry,'d'.repeat(24));assert.equal(replaces,1);
  assert.equal(shortsReturn.shortFromHistory(entry,{moviyShorts:{entry,active:'bad-id'}}),entry);
 }finally{global.window=oldWindow;}
});
test('inline more label reserves measured space and never cuts a word or Unicode character in half',()=>{
 assert.equal(fitShortDescription('One two three four five',prefix=>(prefix+' More...').length<=20),'One two');
 assert.equal(fitShortDescription('😀😀😀😀',prefix=>Array.from(prefix).length<=3),'😀😀😀');
});

test('mobile clips follow the finger in both directions and settle at most one clip away',()=>{
 const drag=createShortsDrag();assert.equal(drag.begin(100,400,800,true,true,0),true);
 assert.deepEqual(drag.move(103,280),{offset:-120,dragging:true});
 assert.deepEqual(drag.move(100,-2000),{offset:-800,dragging:true});
 assert.deepEqual(drag.end(200),{direction:1,dragged:true});
 assert.equal(drag.begin(100,400,800,true,true,300),false);
 assert.equal(drag.begin(100,400,800,true,true,600),true);
 assert.deepEqual(drag.move(100,580),{offset:180,dragging:true});
 assert.deepEqual(drag.end(800),{direction:-1,dragged:true});
});
test('short pulls snap back; taps, horizontal seeking and cancelled drags do not change clips',()=>{
 const drag=createShortsDrag();drag.begin(100,400,800,true,true,0);
 assert.equal(drag.move(100,340).offset,-60);assert.deepEqual(drag.end(200),{direction:0,dragged:true});
 drag.begin(100,400,800,true,true,600);assert.deepEqual(drag.move(102,402),{offset:0,dragging:false});assert.deepEqual(drag.end(700),{direction:0,dragged:false});
 drag.begin(100,400,800,true,true,800);assert.deepEqual(drag.move(250,405),{offset:0,dragging:false});assert.equal(drag.end(1000).direction,0);
 drag.begin(100,400,800,true,true,1100);drag.move(100,100);assert.deepEqual(drag.end(1200,true),{direction:0,dragged:true});
});
test('first/last clip edges resist dragging and never navigate to a missing neighbor',()=>{
 const drag=createShortsDrag();drag.begin(100,400,800,false,false,0);
 assert.ok(drag.move(100,700).offset<100);assert.equal(drag.end(200).direction,0);
 drag.begin(100,400,800,false,false,600);assert.ok(drag.move(100,100).offset>-100);assert.equal(drag.end(800).direction,0);
});
test('quick short flicks advance one clip while slow pulls, held fingers and tiny taps snap back',()=>{
 const flick=createShortsDrag();flick.begin(100,400,800,true,true,0);flick.move(100,345,60);flick.move(100,345,70);assert.equal(flick.end(70).direction,1);
 const down=createShortsDrag();down.begin(100,400,800,true,true,0);down.move(100,450,50);assert.equal(down.end(55).direction,-1);
 const slow=createShortsDrag();slow.begin(100,400,800,true,true,0);slow.move(100,345,500);assert.equal(slow.end(510).direction,0);
 const held=createShortsDrag();held.begin(100,400,800,true,true,0);held.move(100,345,50);held.move(100,345,700);assert.equal(held.end(710).direction,0);
 const tiny=createShortsDrag();tiny.begin(100,400,800,true,true,0);tiny.move(100,390,10);assert.equal(tiny.end(15).direction,0);
 const cancelled=createShortsDrag();cancelled.begin(100,400,800,true,true,0);cancelled.move(100,345,50);assert.equal(cancelled.end(55,true).direction,0);
});

test('wheel momentum advances exactly one video and a new gesture advances the next', () => {
  const moves = [], gesture = createShortsGesture(direction => moves.push(direction));
  for (let time = 0; time < 1000; time += 20) gesture.wheel(40, time);
  assert.deepEqual(moves, [1]);
  gesture.wheel(-60, 1400); assert.deepEqual(moves, [1, -1]);
});
test('up/down swipe and arrow presses each move one clip, horizontal/short drags do nothing', () => {
  const moves = [], gesture = createShortsGesture(direction => moves.push(direction));
  gesture.swipe(0, -90, 0); gesture.swipe(0, -90, 50); // transition lock
  gesture.swipe(0, 90, 600); gesture.swipe(100, 20, 1200); gesture.swipe(0, 20, 1800);
  gesture.step(1, 2000); gesture.step(-1, 2600);
  assert.deepEqual(moves, [1, -1, 1, -1]);
});
test('each separate arrow-button click advances one clip, including rapid clicks', () => {
  const moves = [], gesture = createShortsGesture(direction => moves.push(direction));
  gesture.press(1, 0); gesture.press(1, 50); gesture.press(-1, 100);
  assert.deepEqual(moves, [1, 1, -1]);
});

test('feed paginates both ways without duplicate clips and preserves the other direction', async () => {
  const calls = [], read = async params => {
    calls.push(params);
    if (params.around) return { items: [{ id: 'b' }, { id: 'c' }], nextCursor: 'c', previousCursor: 'b', hasMore: true, hasPrevious: true };
    if (params.direction === 'previous') return { items: [{ id: 'a' }, { id: 'b' }], nextCursor: 'b', previousCursor: null, hasMore: true, hasPrevious: false };
    return { items: [{ id: 'c' }, { id: 'd' }], nextCursor: null, previousCursor: 'c', hasMore: false, hasPrevious: true };
  };
  const feed = createShortsFeed(read, 'c'); await feed.load(); await feed.load('previous'); await feed.load('next');
  assert.deepEqual(feed.getSnapshot().items.map(item => item.id), ['a', 'b', 'c', 'd']);
  assert.equal(feed.getSnapshot().hasMore, false); assert.equal(feed.getSnapshot().hasPrevious, false);
  assert.deepEqual(calls, [{ around: 'c' }, { cursor: 'b', direction: 'previous' }, { cursor: 'c', direction: 'next' }]);
});

test('cancelled feed responses cannot publish stale clips', async () => {
  let resolve;
  const feed = createShortsFeed(() => new Promise(done => { resolve = done; }));
  const pending = feed.load(); feed.cancel();
  resolve({ items: [{ id: 'late' }], hasMore: false, hasPrevious: false, nextCursor: null, previousCursor: null });
  await pending; assert.deepEqual(feed.getSnapshot().items, []);
});

const {isShortTap,seekShort,toggleShort}=load('src/components/shorts/shorts-playback.ts');
test('pause/resume keeps the same playback time; seeking never starts a paused video',async()=>{
 const video={duration:100,currentTime:25,paused:false,play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;}};
 await toggleShort(video);assert.equal(video.paused,true);assert.equal(video.currentTime,25);
 seekShort(video,60);assert.equal(video.currentTime,60);assert.equal(video.paused,true);
 await toggleShort(video);assert.equal(video.paused,false);assert.equal(video.currentTime,60);
 seekShort(video,1000);assert.equal(video.currentTime,100);assert.equal(video.paused,false);
 seekShort(video,-10);assert.equal(video.currentTime,0);
 seekShort(video,NaN);assert.equal(video.currentTime,0);
});
test('only a brief stationary tap pauses; swipes and long presses do not',()=>{
 const start={x:20,y:80,time:0};
 assert.equal(isShortTap(start,24,83,180),true);
 assert.equal(isShortTap(start,20,10,180),false);
 assert.equal(isShortTap(start,20,80,700),false);
 assert.equal(isShortTap(null,20,80,180),false);
});
function hookHarness(){const state=[],refs=[];let si=0,ri=0;return {state,refs,reset(){si=ri=0;},react:{useState(initial){const i=si++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],next=>{state[i]=typeof next==='function'?next(state[i]):next;}];},useRef(initial){return refs[ri++]??={current:initial};},useEffect(){}}};}
function findNode(tree,predicate){if(!tree||typeof tree!=='object')return null;if(predicate(tree))return tree;for(const child of [tree.props?.children].flat(Infinity)){const found=findNode(child,predicate);if(found)return found;}return null;}
test('like button updates only its Shorts ID, coalesces rapid clicks and restores the count on failure',async()=>{
 const h=hookHarness(),calls=[];let finish,allow=true,fail=false;
 const {ShortLikeButton}=load('src/components/shorts/ShortLikeButton.tsx',{'react':h.react,'@/components/auth/auth-state':{useAuth:()=>({token:'session',requireAuth:()=>allow})},'@/i18n/useT':{useT:()=>key=>key},'@/api/shorts':{setShortLike:(id,liked)=>{calls.push({id,liked});return fail?Promise.reject(Error('offline')):new Promise(resolve=>{finish=resolve;});}}});
 const render=()=>{h.reset();return ShortLikeButton({id:'short-id',initialCount:2});};
 let tree=render(),button=findNode(tree,node=>node.type==='button');allow=false;button.props.onClick();assert.equal(calls.length,0);allow=true;
 button.props.onClick();button.props.onClick();assert.deepEqual(calls,[{id:'short-id',liked:true}]);tree=render();assert.equal(findNode(tree,node=>node.type==='button').props['aria-pressed'],true);assert.equal(findNode(tree,node=>node.props?.['aria-live']==='polite').props.children,'3');
 finish({shortId:'short-id',liked:true,likeCount:3});await new Promise(resolve=>setImmediate(resolve));
 fail=true;findNode(render(),node=>node.type==='button').props.onClick();await new Promise(resolve=>setImmediate(resolve));tree=render();assert.equal(findNode(tree,node=>node.type==='button').props['aria-pressed'],true);assert.equal(findNode(tree,node=>node.props?.['aria-live']==='polite').props.children,'3');assert.ok(findNode(tree,node=>node.props?.role==='alert'));
});

test('like API sends an authenticated idempotent request for a Shorts ID without accepting a movie ID',async()=>{
 const oldFetch=global.fetch,calls=[];let token='user-token';
 global.fetch=async(url,init)=>{calls.push({url,init});return {ok:true,json:async()=>({ok:true,data:{shortId:'clip',liked:true,likeCount:1}})};};
 try{
  const api=load('src/api/shorts.ts',{'./client':{apiBaseUrl:'https://api.example',readAuthToken:()=>token}});
  await api.setShortLike('clip',true,new AbortController().signal);
  assert.equal(calls[0].url,'https://api.example/api/shorts/clip/like');assert.equal(calls[0].init.method,'PUT');assert.equal(calls[0].init.keepalive,true);assert.equal(calls[0].init.headers.get('Authorization'),'Bearer user-token');assert.deepEqual(JSON.parse(calls[0].init.body),{liked:true});
  token='';await assert.rejects(api.setShortLike('clip',true,new AbortController().signal));assert.equal(calls.length,1);
 }finally{global.fetch=oldFetch;}
});

test('leaving the active Short aborts only its read; an already clicked like still finishes saving',async()=>{
 const h=hookHarness(),effects=[],oldDocument=global.document,oldWindow=global.window;let complete,writeSignal,readSignal,saved=null;
 global.document={hidden:false};global.window={setInterval:()=>1,clearInterval(){},addEventListener(){},removeEventListener(){}};
 const react={...h.react,useEffect:effect=>effects.push(effect)};
 const {ShortLikeButton}=load('src/components/shorts/ShortLikeButton.tsx',{'react':react,'@/components/auth/auth-state':{useAuth:()=>({token:'session',requireAuth:()=>true})},'@/i18n/useT':{useT:()=>key=>key},'@/api/shorts':{
  fetchShortLike:(_id,signal)=>{readSignal=signal;return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));},
  setShortLike:(id,liked,signal)=>{writeSignal=signal;return new Promise(resolve=>{complete=()=>{saved={id,liked};resolve({shortId:id,liked,likeCount:1});};});}
 }});
 try{
  h.reset();const tree=ShortLikeButton({id:'short-leaving',initialCount:0}),cleanup=effects[0]();
  findNode(tree,node=>node.type==='button').props.onClick();cleanup();
  assert.equal(readSignal.aborted,true);assert.equal(writeSignal.aborted,false);
  complete();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(saved,{id:'short-leaving',liked:true});
 }finally{global.document=oldDocument;global.window=oldWindow;}
});
test('mobile player routes video drags to a live offset, excludes progress, and consumes a swipe before pause handling',()=>{
 const h=hookHarness(),items=['a','b','c'].map(id=>({id}));
 const {ShortsPlayer}=load('src/components/shorts/ShortsPlayer.tsx',{'react':h.react,'next/link':{default:'link'},'next/navigation':{useRouter:()=>({push(){}})},'@/hooks/useShortsFeed':{useShortsFeed:()=>({items,loading:false,loaded:true,error:null,hasMore:false,hasPrevious:false,feed:{}})},'./shorts-gesture':{createShortsGesture},'./shorts-drag':{createShortsDrag},'./shorts-return':shortsReturn,'./ShortClip':{ShortClip:'clip'},'./ShortSoundButton':{ShortSoundButton:'sound'},'./ShortsLoader':{ShortsLoader:'loader'},'@/components/icons':{},'@/i18n/useT':{useT:()=>key=>key}});
 const render=()=>{h.reset();return ShortsPlayer({id:'b'});};
 let tree=render(),view=findNode(tree,node=>!!node.props?.onPointerDownCapture),offset='0px';
 let activeClip=findNode(tree,node=>node.type==='clip'&&node.props.active);assert.equal(activeClip.props.muted,false);
 activeClip.props.onMutedChange(true);tree=render();assert.equal(findNode(tree,node=>node.type==='clip'&&node.props.active).props.muted,true);
 const dom={clientHeight:800,style:{setProperty(_name,value){offset=value;}}};view.props.ref.current=dom;
 const event={isPrimary:true,button:0,pointerId:1,clientX:100,clientY:400,currentTarget:dom,target:{closest:()=>null},preventDefault(){},stopPropagation(){}};
 view.props.onPointerDownCapture(event);view.props.onPointerMove({...event,clientY:100});assert.equal(offset,'0px'); // progress/control is not a video surface
 event.target={closest:selector=>selector.includes('[data-shorts-swipe]')?{}:null};view.props.onPointerDownCapture(event);view.props.onPointerMove({...event,clientY:300});assert.equal(offset,'-100px');
 view=findNode(render(),node=>!!node.props?.onPointerDownCapture);
 assert.ok(findNode(render(),node=>node.props?.className?.includes('transition-none')&&node.props?.style?.transform));
 let consumed=false;view.props.onPointerUpCapture({...event,clientY:180,stopPropagation(){consumed=true;}});
 assert.equal(consumed,true);assert.equal(offset,'0px');tree=render();activeClip=findNode(tree,node=>node.type==='clip'&&node.props.active);assert.equal(activeClip.props.item.id,'c');assert.equal(activeClip.props.muted,true);
 let prevented=false;view.props.onClickCapture({detail:1,preventDefault(){prevented=true;},stopPropagation(){}});assert.equal(prevented,true);
 prevented=false;view.props.onClickCapture({detail:1,preventDefault(){prevented=true;},stopPropagation(){}});assert.equal(prevented,false);
 activeClip.props.onMutedChange(false);tree=render();assert.equal(findNode(tree,node=>node.type==='clip'&&node.props.active).props.muted,false);
});
test('clip taps pause, swipes never pause, and description expansion does not alter playback',async()=>{
 const h=hookHarness(),video={paused:false,currentTime:12,duration:100,play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;}};
 let telegram=false;
 const {ShortClip}=load('src/components/shorts/ShortClip.tsx',{'react':h.react,'@/api/shorts':{},'@/components/icons':{PlayIcon:'play'},'@/i18n/useT':{useT:()=>key=>key},'@/components/telegram/TelegramFullscreen':{useTelegramChrome:()=>({active:telegram})},'./ShortMovieInfo':{ShortMovieInfo:'movie'},'./ShortProgress':{ShortProgress:'progress'},'./ShortsLoader':{ShortsLoader:'loader'},'./ShortSoundButton':{ShortSoundButton:'sound'},'./ShortLikeButton':{ShortLikeButton:'like'},'./ShortWishlistButton':{ShortWishlistButton:'wishlist'},'./ShortShareButton':{ShortShareButton:'share'},'./shorts-playback':{isShortTap,seekShort,toggleShort},'./shorts-description':{fitShortDescription}});
 const item={id:'one',movieId:42,videoUrl:'video',thumbnailUrl:'poster',description:'Long description. '.repeat(30)},memory=new Map();
 const render=()=>{h.reset();return ShortClip({item,active:true,memory,muted:false,onMutedChange(){}});};
 let tree=render();h.refs[0].current=video;
 assert.equal(findNode(tree,node=>node.type==='wishlist').props.movieId,42);
 assert.ok(findNode(tree,node=>node.type==='loader'));
 let media=findNode(tree,node=>node.type==='video');media.props.onCanPlay({currentTarget:video});tree=render();assert.equal(findNode(tree,node=>node.type==='loader'),null);
 media=findNode(tree,node=>node.type==='video');media.props.onWaiting();tree=render();assert.ok(findNode(tree,node=>node.type==='loader'));
 media=findNode(tree,node=>node.type==='video');media.props.onPlaying();tree=render();assert.equal(findNode(tree,node=>node.type==='loader'),null);
 media.props.onStalled({currentTarget:{paused:false,readyState:4}});assert.equal(findNode(render(),node=>node.type==='loader'),null);
 assert.ok(findNode(tree,node=>node.props?.className?.startsWith('shorts-modal-details')).props.className.includes('bottom-[env(safe-area-inset-bottom,0px)]'));
 telegram=true;tree=render();assert.ok(findNode(tree,node=>node.props?.className?.startsWith('shorts-modal-details')).props.className.includes('bottom-[calc(64px+env(safe-area-inset-bottom,0px))]'));telegram=false;
 const pointer={isPrimary:true,button:0,clientX:20,clientY:80,pointerId:1,currentTarget:{setPointerCapture(){}}};
 let surface=findNode(tree,node=>node.props?.role==='button');surface.props.onPointerDown(pointer);surface.props.onPointerMove({...pointer,clientY:5});surface.props.onPointerUp({...pointer,clientY:5});assert.equal(video.paused,false);
 surface.props.onPointerDown(pointer);surface.props.onPointerUp(pointer);assert.equal(video.paused,true);assert.equal(video.currentTime,12);
 tree=render();let description=findNode(tree,node=>node.props?.className?.startsWith('shorts-modal-description '));
 assert.equal(description.props['aria-expanded'],false);description.props.onClick({currentTarget:{scrollTop:0}});tree=render();description=findNode(tree,node=>node.props?.className?.startsWith('shorts-modal-description '));assert.equal(description.props['aria-expanded'],true);assert.equal(video.paused,true);
 description.props.onClick({currentTarget:{scrollTop:0}});surface=findNode(render(),node=>node.props?.role==='button');surface.props.onPointerDown(pointer);surface.props.onPointerUp(pointer);assert.equal(video.paused,false);assert.equal(video.currentTime,12);
});
test('movie card uses the linked movie ID, poster and Kinopoisk fallback',()=>{
 const display=load('src/utils/movieDisplay.ts');
 const {ShortMovieInfo}=load('src/components/shorts/ShortMovieInfo.tsx',{'next/link':{default:'link'},'@/api/wishlist':{moviePosterUrl:value=>value},'@/components/language/language-state':{useLanguage:()=>({language:'uz'})},'@/utils/movieDisplay':display,'@/i18n/useT':{useT:()=>key=>key}});
 const item={movieId:42,title:'Clip title',thumbnailUrl:'clip-poster',movie:{title:{uz:'Linked movie'},homeImgPoster:'film-poster',genre:{uz:['Drama']},ratingImdb:null,ratingKinopoisk:7.4}};
 let tree=ShortMovieInfo({item});
 assert.equal(findNode(tree,node=>node.type==='link').props.href,'/movie/42');
 assert.equal(findNode(tree,node=>node.type==='img').props.src,'film-poster');
 assert.ok(findNode(tree,node=>node.type==='img'&&node.props.alt==='Kinopoisk'));
 item.movie.ratingImdb=8.1;tree=ShortMovieInfo({item});assert.ok(findNode(tree,node=>node.type==='img'&&node.props.alt==='IMDb'));
});

test('progress updates from the video, seeks on range changes, and preserves pause through keyboard seeking',()=>{
 const h=hookHarness(),effects=[],listeners=new Map(),frames=new Map();let frameId=0;
 const video={duration:100,currentTime:20,paused:true,addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name){listeners.delete(name);}};
 const previousRAF=global.requestAnimationFrame,previousCancel=global.cancelAnimationFrame;
 global.requestAnimationFrame=callback=>{frames.set(++frameId,callback);return frameId;};global.cancelAnimationFrame=id=>frames.delete(id);
 let first=true;
 const react={...h.react,useEffect(fn){if(first)effects.push(fn);}};
 const {ShortProgress}=load('src/components/shorts/ShortProgress.tsx',{'react':react,'@/i18n/useT':{useT:()=>key=>key},'./shorts-playback':{seekShort}});
 const render=()=>{h.reset();const tree=ShortProgress({videoRef:{current:video},active:true});first=false;return tree;};
 let cleanup;
 try{
  render();cleanup=effects[0]();for(const [id,fn] of frames){frames.delete(id);fn();}
  let tree=render(),range=findNode(tree,node=>node.type==='input');assert.equal(range.props.max,100);assert.equal(range.props.value,20);
  range.props.onChange({target:{value:'65'}});assert.equal(video.currentTime,65);assert.equal(video.paused,true);
  range=findNode(render(),node=>node.type==='input');assert.equal(range.props.value,65);
  range.props.onKeyDown({key:'ArrowRight',preventDefault(){},stopPropagation(){}});assert.equal(video.currentTime,70);assert.equal(video.paused,true);
  video.currentTime=12;listeners.get('timeupdate')();range=findNode(render(),node=>node.type==='input');assert.equal(range.props.value,12);
 }finally{cleanup?.();global.requestAnimationFrame=previousRAF;global.cancelAnimationFrame=previousCancel;}
});

test('player closes to its origin and uses dots while the initial feed loads',()=>{
 const h=hookHarness();
 const {ShortsPlayer}=load('src/components/shorts/ShortsPlayer.tsx',{'react':h.react,'next/link':{default:'link'},'next/navigation':{useRouter:()=>({replace(){}})},'@/hooks/useShortsFeed':{useShortsFeed:()=>({items:[],loading:true,loaded:false,error:null,hasMore:false,hasPrevious:false,feed:{}})},'./shorts-gesture':{createShortsGesture},'./shorts-drag':{createShortsDrag},'./shorts-return':shortsReturn,'./ShortClip':{ShortClip:'clip'},'./ShortSoundButton':{ShortSoundButton:'sound'},'./ShortsLoader':{ShortsLoader:'dots'},'@/components/icons':{},'@/i18n/useT':{useT:()=>key=>key}});
 h.reset();let tree=ShortsPlayer({id:'a'.repeat(24),returnTo:'/home'});
 assert.equal(findNode(tree,n=>n.type==='link').props.href,'/home');assert.ok(findNode(tree,n=>n.type==='dots'));assert.equal(findNode(tree,n=>n.props?.className?.includes('animate-pulse')),null);
 h.reset();tree=ShortsPlayer({id:'a'.repeat(24)});assert.equal(findNode(tree,n=>n.type==='link').props.href,'/shorts');
});
