const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const m={exports:{}};new Function('require','exports','module',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),m.exports,m);return m.exports;}
const {shortsSnapDirection:snap}=load('components/shorts/shorts-snap.ts');
test('one drag selects at most one neighbor; tiny/slow drags, opposite velocity and edges return',()=>{
 assert.equal(snap(-2000,-9000,800,true,true),1);assert.equal(snap(2000,9000,800,true,true),-1);
 assert.equal(snap(-5,-9000,800,true,true),0);assert.equal(snap(-40,0,800,true,true),0);assert.equal(snap(-40,900,800,true,true),0);
 assert.equal(snap(-40,-900,800,true,true),1);assert.equal(snap(-200,-900,800,true,false),0);assert.equal(snap(200,900,800,false,true),0);
});
test('pager follows finger, settles in 350ms, renders only neighbors and excludes the seek bar',()=>{
 const values=[],selected=[],animations=[];let pan;
 const builder={maxPointers(){return this;},activeOffsetY(){return this;},failOffsetX(){return this;},onTouchesDown(fn){this.down=fn;return this;},onUpdate(fn){this.update=fn;return this;},onEnd(fn){this.end=fn;return this;},onFinalize(fn){this.finalize=fn;return this;}};
 const {ShortsPager}=load('components/shorts/ShortsPager.tsx',{'react':{useLayoutEffect:fn=>fn(),useCallback:fn=>fn},'expo-router':{useFocusEffect(){}},'react-native':{View:'view',StyleSheet:{absoluteFill:{}}},'react-native-gesture-handler':{Gesture:{Pan:()=>pan=builder},GestureDetector:'detector'},'react-native-reanimated':{__esModule:true,default:{View:'animated'},cancelAnimation(){},Easing:{out:x=>x,cubic:{}},useSharedValue:v=>{const value={value:v};values.push(value);return value;},useAnimatedStyle:fn=>fn(),withTiming:(target,options,done)=>{animations.push({target,...options});done?.(true);return target;}},'react-native-worklets':{scheduleOnRN:(fn,...args)=>fn(...args)},'./shorts-snap':{shortsSnapDirection:snap}});
 const tree=ShortsPager({items:Array.from({length:1000},(_,i)=>({id:String(i)})),index:5,height:800,bottomInset:8,expanded:false,onSelect:i=>selected.push(i),renderItem:()=>null});
 assert.equal(tree.props.children.props.children.filter(Boolean).length,3);
 let failed=0;pan.down({allTouches:[{y:780}]},{fail(){failed++;}});assert.equal(failed,1);
 pan.update({translationY:-100});assert.equal(values[0].value,4100);
 pan.end({translationY:-1600,velocityY:-9000});assert.deepEqual(selected,[6]);assert.equal(animations[0].duration,350);assert.equal(animations[0].target,4800);
 pan.down({allTouches:[{y:200}]},{fail(){failed++;}});assert.equal(failed,2);
});
