const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}) {
  const module={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  new Function('require','exports','module',code)(name=>mocks[name]??require(name),module.exports,module);return module.exports;
}
function nodes(node) {if(!node||typeof node!=='object')return [];if(Array.isArray(node))return node.flatMap(nodes);return [node,...nodes(node.props?.children)];}
for(const native of [false,true])test(`${native?'native':'web'} Profile shows real saved counts and opens the existing saved pages`,()=>{
  const navigated=[],auth=[];let profile={id:'owner'};
  const mocks={
    react:{useCallback:fn=>fn},'next/navigation':{useRouter:()=>({push:url=>navigated.push(url)})},
    '@/components/auth/auth-state':{useAuth:()=>({profile,openAuthModal:()=>auth.push(true)})},
    '@/components/theme/theme-state':{useTheme:()=>({colors:{}})},'@/src/stores/useThemeStore':{useTheme:()=>({colors:{}})},
    '@/hooks/useSavedItemCounts':{useSavedItemCounts:()=>({moviesCount:3,chatsCount:2})},
    '@/components/language/LanguageModal':{LanguageModal:'language'},'@/components/profile/ProfileHeader':{ProfileHeader:'header'},'@/components/profile/ProfileMenuCard':{ProfileMenuCard:'menu'},
    '@/i18n/useT':{useT:()=>key=>key},'react-i18next':{useTranslation:()=>({t:key=>key})},
    'react-native':{ScrollView:'scroll',View:'view',StyleSheet:{create:styles=>styles}},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},
    'expo-router':{router:{push:url=>navigated.push(url)},useFocusEffect(){}},
    '@/src/stores/useAuthStore':{useAuthStore:select=>select({profile,openAuthModal:()=>auth.push(true),logout:async()=>{}})},
    '@/src/stores/useWishlistStore':{useWishlistStore:select=>select({movieIds:[1,2,3],loadIds:async()=>{},clear(){}})},
    '@/src/stores/useChatStore':{useChatStore:select=>select({owner:'owner',conversations:[{id:'one'},{id:'two'}]})},
  };
  const page=load(native?'../clientNative/app/profile.tsx':'src/app/profile/page.tsx',mocks).default;
  let menu=nodes(page()).find(node=>node.type==='menu');
  assert.equal(menu.props.moviesCount,3);assert.equal(menu.props.chatsCount,2);
  menu.props.onSavedChats();menu.props.onSavedMovies();assert.deepEqual(navigated,['/saved-conversations','/favorites']);
  profile=null;menu=nodes(page()).find(node=>node.type==='menu');menu.props.onSavedChats();menu.props.onSavedMovies();
  assert.equal(navigated.length,2);assert.equal(auth.length,2);
});
test('shared web counts use wishlist IDs and chat summaries and do not expose the previous account count',async()=>{
  let token='owner-token',profile={id:'owner'},state=null;const effects=[];
  const {useSavedItemCounts}=load('src/hooks/useSavedItemCounts.ts',{
    react:{useState:()=>[state,value=>{state=value;}],useEffect:fn=>effects.push(fn)},
    '@/api/wishlist':{fetchWishlistIds:async()=>[10,20,30]},
    '@/components/auth/auth-state':{useAuth:()=>({profile,token})},
    '@/components/chat/chat-state':{useChat:()=>({initialized:true,conversations:[{id:1},{id:2}]})},
    './useWishlistRevision':{useWishlistRevision:()=>0},
  });
  assert.deepEqual(useSavedItemCounts(),{moviesCount:0,chatsCount:2});effects.shift()();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(useSavedItemCounts(),{moviesCount:3,chatsCount:2});
  token='different-token';assert.equal(useSavedItemCounts().moviesCount,0);
  profile=null;assert.deepEqual(useSavedItemCounts(),{moviesCount:0,chatsCount:0});
});
