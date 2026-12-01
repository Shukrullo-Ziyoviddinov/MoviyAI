const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,mocks={}){const m={exports:{}};new Function('require','exports','module',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),m.exports,m);return m.exports;}
test('detail route renders after the movie read without blocking on comments, recommendations or trailers',async()=>{
 let primary=0;const movie={id:8001,title:{uz:'Film'},specs:{year:2020},description:{uz:{text:'Overview'}},genre:{uz:['Drama']}};
 const page=load('src/app/movie/[id]/page.tsx',{'react':{cache:fn=>fn},'next/navigation':{notFound(){throw Error('404');},permanentRedirect(){throw Error('redirect');}},'@/api/movies':{fetchMovieById:async()=>{primary++;return movie;},moviePosterUrl:()=>''},'@/components/movie/MovieDetailScreen':{MovieDetailScreen:'screen'},'@/utils/movieDisplay':{displayMovieTitle:m=>m.title.uz},'@/utils/site':{moviePath:id=>'/movie/'+id,siteName:'MoviyAI',siteOrigin:()=> 'https://www.moviyai.uz'}});
 const tree=await page.default({params:Promise.resolve({id:'8001'})});assert.equal(primary,1);assert.equal(tree.type,'screen');assert.equal(tree.props.movie,movie);assert.equal(tree.props.loadExtras,true);assert.equal(tree.key,'8001');
 const metadata=await page.generateMetadata({params:Promise.resolve({id:'8001'})});assert.equal(metadata.alternates.canonical,'https://www.moviyai.uz/movie/8001');assert.match(metadata.title,/Film/);
 await assert.rejects(page.default({params:Promise.resolve({id:'bad'})}),/404/);
});
test('secondary requests are independent, trailer lookup is lazy and leaving aborts stale work',async()=>{
 const states=[],effects=[],requests=[],comments=[];let slot=0,resolveComments,resolveSimilar,resolveTrailers;
 const react={useState:initial=>{const i=slot++;if(!(i in states))states[i]=initial;return[states[i],v=>{states[i]=v;}];},useEffect:fn=>effects.push(fn)};
 const api={fetchMovieComments:(id,limit,signal)=>{requests.push({kind:'comments',id,limit,signal});return new Promise(r=>resolveComments=r);},fetchSimilarMovies:(id,limit,signal)=>{requests.push({kind:'similar',id,limit,signal});return new Promise(r=>resolveSimilar=r);},fetchSimilarTrailers:(id,limit,signal)=>{requests.push({kind:'trailers',id,limit,signal});return new Promise(r=>resolveTrailers=r);}};
 const {useMovieExtras}=load('src/hooks/useMovieExtras.ts',{'react':react,'@/api/movies':api});
 const render=open=>{slot=0;return useMovieExtras(8001,true,open,(items,count)=>comments.push({items,count}));};
 let view=render(false);const cleanup=effects[0]();effects[1]();assert.deepEqual(requests.map(r=>r.kind),['comments','similar']);assert.equal(view.commentsLoading,true);
 resolveSimilar([{id:9}]);await new Promise(setImmediate);view=render(false);assert.deepEqual(view.similar,[{id:9}]);assert.equal(view.commentsLoading,true);
 resolveComments({comments:[{id:'one'}],commentCount:1});await new Promise(setImmediate);assert.equal(comments.length,1);assert.equal(render(false).commentsLoading,false);
 render(true);const trailerCleanup=effects.at(-1)();assert.equal(requests.at(-1).kind,'trailers');trailerCleanup();resolveTrailers([{id:10}]);await new Promise(setImmediate);assert.equal(render(false).trailers,null);
 cleanup();assert.equal(requests[0].signal.aborted,true);
});
test('movie and section routes provide immediate loading boundaries while section prefetch stays partial',()=>{
 assert.ok(fs.existsSync('src/app/movie/[id]/loading.tsx'));assert.ok(fs.existsSync('src/app/recommendations/[categoryName]/loading.tsx'));
 const category=fs.readFileSync('src/components/home/MovieCategoryRow.tsx','utf8');assert.ok(!category.includes('prefetch={false}'));
});
