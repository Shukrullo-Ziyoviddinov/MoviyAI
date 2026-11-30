const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks){const m={exports:{}};new Function('require','exports','module',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(name=>Object.hasOwn(mocks,name)?mocks[name]:require(name),m.exports,m);return m.exports;}
function harness(){const states=[],refs=[],effects=[];let si=0,ri=0;return{refs,effects,reset(){si=ri=0;},react:{useEffect(fn){effects.push(fn);},useState(value){const i=si++;if(!(i in states))states[i]=value;return[states[i],value=>{states[i]=typeof value==='function'?value(states[i]):value;}];},useRef(value){return refs[ri++]??={current:value};}}};}
function find(tree,predicate){if(!tree||typeof tree!=='object')return null;if(predicate(tree))return tree;for(const child of [tree.props?.children].flat(Infinity)){const result=find(child,predicate);if(result)return result;}return null;}
test('cover reuses movie skeleton until the renewed image actually loads, including cache hits',async()=>{
 const h=harness();let reads=0;
 const {ShortThumbnail}=load('src/components/shorts/ShortThumbnail.tsx',{'react':h.react,'@/api/shorts':{refreshShort:async()=>{reads++;return{thumbnailUrl:'renewed'};}},'@/components/home/MovieCard':{MovieCardSkeleton:'movie-skeleton'}});
 const render=()=>{h.reset();return ShortThumbnail({item:{id:'a',thumbnailUrl:'expired',movie:{homeImgPoster:'fallback'}}});};
 let tree=render();assert.ok(find(tree,n=>n.type==='movie-skeleton'));find(tree,n=>n.type==='img').props.onError();await new Promise(setImmediate);
 tree=render();assert.equal(reads,1);assert.equal(find(tree,n=>n.type==='img').props.src,'renewed');assert.ok(find(tree,n=>n.type==='movie-skeleton'));
 find(tree,n=>n.type==='img').props.ref({complete:true,naturalWidth:100});assert.equal(find(render(),n=>n.type==='movie-skeleton'),null);
});
test('already-failed media recovers even if its error event preceded activation; same-URL reload resumes',async()=>{
 const oldWindow=global.window,oldDocument=global.document;let loads=0,plays=0,reads=0,cleanup;
 global.window={setInterval(){return 1;},clearInterval(){}};global.document={hidden:false};
 const h=harness(),listeners=new Map(),video={error:{code:2},paused:true,currentTime:0,readyState:0,load(){loads++;},play(){plays++;this.paused=false;return Promise.resolve();},addEventListener(n,f){listeners.set(n,f);},removeEventListener(n){listeners.delete(n);}};
 const mocks={'react':h.react,'@/api/shorts':{refreshShort:async()=>{reads++;return{videoUrl:'same-url'};}},'@/components/icons':{},'@/i18n/useT':{useT:()=>k=>k},'@/components/telegram/TelegramFullscreen':{useTelegramChrome:()=>({active:false})},'./ShortMovieInfo':{},'./ShortProgress':{},'./shorts-playback':{},'./shorts-description':{},'./ShortsLoader':{},'./ShortSoundButton':{},'./ShortLikeButton':{},'./ShortWishlistButton':{},'./ShortShareButton':{}};
 const {ShortClip}=load('src/components/shorts/ShortClip.tsx',mocks);
 try{
  const tree=ShortClip({item:{id:'a',videoUrl:'same-url',description:''},active:true,memory:new Map(),muted:false,onMutedChange(){}});h.refs[0].current=video;
  cleanup=h.effects[0]();await new Promise(setImmediate);assert.equal(reads,1);assert.equal(loads,1);
  find(tree,n=>n.type==='video').props.onCanPlay({currentTarget:video});await new Promise(setImmediate);assert.equal(plays,1);
  listeners.get('error')();await new Promise(setImmediate);assert.equal(reads,1);
 }finally{cleanup?.();global.window=oldWindow;global.document=oldDocument;}
});
