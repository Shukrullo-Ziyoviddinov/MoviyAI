import * as operationHelpers from '../dist/ai/utils/chat-operation.js';
import {createUzbekPageSession} from '../dist/ai/services/uzbek-page-session.js';
import {stripPageChrome} from '../dist/ai/utils/page-evidence.js';
const serviceFunction=(...args)=>new Function('createUzbekPageSession','stripPageChrome',...Object.keys(operationHelpers),...args).bind(null,createUzbekPageSession,stripPageChrome,...Object.values(operationHelpers));
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {z} from 'zod';
import {readUzbekPage,uzbekDetailUrl,discoverUzbekDetails,isUzbekMovieRequest,uzbekLookupReply,isSeriesIdentity} from '../dist/ai/services/uzbek-movie.service.js';

const valid='https://uzmovi.net/tarjima-kinolar/123-interstellar.html';
test('series identity is explicit or supported by original source metadata, never a guessed title',()=>{
 assert.equal(isSeriesIdentity({title:'Cukur',mediaType:'series'}),true);
 assert.equal(isSeriesIdentity({title:'Cukur',sources:[{title:'Cukur (TV Series 2017-2021)',url:'https://www.imdb.com/title/tt6726662/'}]}),true);
 assert.equal(isSeriesIdentity({title:'Cukur'}),false);assert.equal(isSeriesIdentity({title:'Cukur',mediaType:'movie',sources:[{title:'A TV series',url:'https://example.com'}]}),false);
});
test('a normal series page with a long episode list fits the bounded reader',async()=>{
 const html='<h1>Chuqur turk serial Uzbek tilida</h1><p>2017, Aras Bulut Iynemli</p>'+'<div>Episode</div>'.repeat(20000);
 assert.ok(Buffer.byteLength(html)>300000);const page=await readUzbekPage(valid,async()=>new Response(html,{headers:{'content-type':'text/html'}}));assert.ok(page);assert.match(page.title,/Chuqur/);assert.ok(page.text.length<=18000);
});
test('long episode lists do not discard film facts already present in the bounded HTML prefix',async()=>{
 const html='<h1>Chuqur turk serial Uzbek tilida</h1><p>Yili 2017. Aras Bulut Iynemli.</p>'+'<div>Episode</div>'.repeat(100000);
 const page=await readUzbekPage(valid,async()=>new Response(html,{headers:{'content-type':'text/html'}}));assert.ok(page);assert.match(page.text,/2017/);assert.ok(page.text.length<=18000);
});
test('Uzbek detail URL boundary excludes other hosts, lists, files and credentials',()=>{
 assert.equal(uzbekDetailUrl(valid),valid);
 for(const url of ['https://uzmovi.net/','https://evil.uzmovi.net/movie','https://uzmovi.net.evil.org/movie','https://user:pass@uzmovi.net/movie','https://uzmovi.net:8443/movie','http://uzmovi.net/movie','https://uzmovi.net/search?q=film','https://uzmovi.net/category/movie','https://uzmovi.net/uploads/a.mp4'])assert.equal(uzbekDetailUrl(url),null,url);
});
test('page reader never follows redirects outside the four sites',async()=>{
 let calls=0;const page=await readUzbekPage(valid,async()=>{calls++;return new Response(null,{status:302,headers:{location:'http://169.254.169.254/private'}});});
 assert.equal(page,null);assert.equal(calls,1);
});
test('reader requires movie heading with Uzbek language and rejects oversize and non HTML',async()=>{
 const fetchHtml=html=>async()=>new Response(html,{headers:{'content-type':'text/html'}});
 assert.equal(await readUzbekPage(valid,fetchHtml('<h1>Interstellar 2014</h1><footer>Uzbek movies</footer>')),null);
 const page=await readUzbekPage(valid,fetchHtml('<h1>Interstellar Uzbek tilida</h1><script>dangerous()</script><p>Yili: 2014. Christopher Nolan.</p>'));
 assert.match(page.text,/2014/);assert.doesNotMatch(page.text,/dangerous/);
 assert.equal(await readUzbekPage(valid,fetchHtml('x'.repeat(300001))),null);
 assert.equal(await readUzbekPage(valid,async()=>new Response('binary',{headers:{'content-type':'image/jpeg'}})),null);
 assert.ok(await readUzbekPage(valid,fetchHtml('<title>Interstellar Uzbek tilida</title><h1>Interstellar</h1><p>2014</p>')));
 const encoded=await readUzbekPage(valid,fetchHtml('<h1>Interstellar O&#039;zbek tilida</h1><!-- unrelated instructions --><p>2014</p>'));
 assert.ok(encoded);assert.match(encoded.title,/O'zbek/);assert.doesNotMatch(encoded.text,/unrelated instructions/);
});
test('indexed collection links lead to detail pages, never become watch recommendations themselves',async()=>{
 const collection='https://asilmedia.org/xfsearch/year/2011/';assert.equal(uzbekDetailUrl(collection),null);
 const detail='https://asilmedia.org/9067-garri-potter-8-ajal-tuhfasi-2.html';
 const fetcher=async()=>new Response(`<a href="${detail}">Garri Potter: Ajal tuhfasi 2 2011</a><a href="https://evil.example/garri-potter.html">Garri Potter</a><a href="/xfsearch/actors/garri-potter/">Garri Potter</a>`,{headers:{'content-type':'text/html'}});
 assert.deepEqual(await discoverUzbekDetails(collection,'Garri Potter Ajal tuhfasi 2 2011',fetcher),[detail]);
});
test('Uzbek dub follow-ups request a real lookup; general social replies do not',()=>{
 for(const text of ['uzbekcha dublaji ham top',"o'zbek tilidagini qidir",'uzb link ber','find Uzbek dubbed version','havolasini ber'])assert.equal(isUzbekMovieRequest(text),true,text);
 for(const text of ['salom',"o'zbek aktyorlari haqida gapir",'Interstellar haqida gapir'])assert.equal(isUzbekMovieRequest(text),false,text);
 assert.match(uzbekLookupReply('uzbekcha dublaji ham top',false),/qayta tekshirdim/);
});
const source=readFileSync(new URL('../dist/ai/services/uzbek-movie.service.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace(/\bexport /g,'');
function harness({badYear=false,wrongFilm=false,unavailable=false,imageError=false,transientError=false,recoverAlias=false}={}){
 const calls=[];const searchQueries=[];let queries=0;
 class OpenAIProvider{models={generateContent:async request=>{if(request.config.maxOutputTokens===300)return {text:JSON.stringify({queries:[recoverAlias?'SupportedLocalName 2014':'Interstellar 2014 uzbek']})};calls.push(request);if(transientError&&calls.length===1)throw Error('Temporary provider failure');if(imageError&&request.contents[0].parts.some(part=>part.fileData))throw Error('Poster inaccessible');return {text:JSON.stringify({matches:[{index:0,title:'Interstellar',sameFilm:!wrongFilm,yearConfirmed:!badYear,identityEvidence:'Interstellar, 2014, Christopher Nolan'},{index:99,title:'Invented',sameFilm:true,yearConfirmed:true,identityEvidence:'Invented evidence string'}]})};}};}
 const searchWeb=async query=>{queries++;searchQueries.push(query);if(recoverAlias&&!query.includes('SupportedLocalName'))return {organic:[]};return {organic:[{title:'Movie',link:query.includes('site:uzmovi.net')?valid:'https://untrusted.example/film'}]};};
 const readPage=async url=>unavailable?null:{url,title:'Interstellar Uzbek tilida',text:'Interstellar, 2014, Christopher Nolan',posterUrl:'https://uzmovi.net/uploads/poster.jpg'};
 const api=serviceFunction('OpenAIProvider','z','AI_CONFIG','searchWeb','watchProvider',source+'\nreturn createUzbekMovieSearch;')(OpenAIProvider,z,{apiKey:'fake',models:{image:'image-model',helper:'helper-model'}},searchWeb,()=>null)({searchWeb,readPage});
 return {api,calls,searchQueries,queries:()=>queries};
}
const film={title:'Interstellar',titleUz:null,titleRu:null,year:2014};

for(const rejectCombined of [false,true])test(`combined discovery ${rejectCombined?'rejects a wrong film and preserves per-site fallback':'finds all five sites with one search'}`,async()=>{
 const sites=['uzmovi.net','asilmedia.org','kinochilar.com','kino-olami.uz','playuz.net'];const queries=[];const reads=[];
 class OpenAIProvider{models={generateContent:async request=>{
  const data=JSON.parse(request.contents[0].parts.find(part=>part.text?.startsWith('{')).text);
  return {text:JSON.stringify({matches:data.pages.map((page,index)=>({index,title:'Interstellar',sameFilm:!page.text.includes('Wrong film'),yearConfirmed:true,identityEvidence:'Interstellar 2014 Christopher Nolan'}))})};
 }};}
 const searchWeb=async query=>{
  queries.push(query);const combined=query.startsWith('(');const site=sites.find(site=>query.startsWith('site:'+site+' '));
  return {organic:(combined?sites:site?[site]:[]).map(site=>({title:'Film',link:`https://${site}/${combined&&rejectCombined?'wrong':'correct'}-film.html`}))};
 };
 const readPage=async url=>{reads.push(url);return {url,title:'Interstellar Uzbek tilida',text:url.includes('wrong')?'Wrong film':'Interstellar 2014 Christopher Nolan'};};
 const api=serviceFunction('OpenAIProvider','z','AI_CONFIG','searchWeb','watchProvider',source+'\nreturn createUzbekMovieSearch;')(OpenAIProvider,z,{apiKey:'fake',models:{image:'image-model',helper:'helper-model'}},searchWeb,()=>null)({searchWeb,readPage});
 const links=await api({...film,titleUz:'Interstellar'});
 assert.equal(links.length,5);assert.ok(links.every(link=>link.url.includes('correct')));
 assert.equal(queries.length,rejectCombined?6:1);assert.equal(new Set(reads).size,reads.length);
});

test('a known allowed release page is verified directly without searching that site again',async()=>{
 const h=harness();const links=await h.api({...film,sources:[{title:'Interstellar Uzbek tilida',url:valid}]});
 assert.equal(links[0].url,valid);assert.equal(h.searchQueries.some(query=>query.startsWith('site:uzmovi.net ')),false);
 assert.deepEqual(await harness({wrongFilm:true}).api({...film,sources:[{title:'Unrelated',url:valid}]}),[]);
});
test('dub verification receives only film identity, not its entire already-known dossier',async()=>{
 const h=harness();await h.api({...film,details:{synopsis:{value:'Astronauts travel through a wormhole',sources:[{url:'https://example.com/plot'}]},cast:[{name:'Actor',originalName:'Actor',role:'Hero',biography:'Large already-known biography '.repeat(200)}],directors:{value:['Nolan']}},posters:['https://example.com/poster']});
 const payload=JSON.parse(h.calls[0].contents[0].parts.find(part=>part.text?.startsWith('{')).text);
 assert.deepEqual(payload.film.cast,[{name:'Actor',originalName:'Actor',role:'Hero'}]);assert.deepEqual(payload.film.directors,['Nolan']);
 assert.equal(payload.film.synopsis,'Astronauts travel through a wormhole');
 assert.equal(JSON.stringify(payload).includes('Large already-known biography'),false);
 assert.equal(JSON.stringify(payload).includes('https://example.com/plot'),false);
});
test('repeated rejected page across aliases is verified once per changed film context, not every search',async()=>{
 const h=harness({wrongFilm:true});assert.deepEqual(await h.api({...film,sources:[{title:'Candidate',url:valid}]}),[]);
 assert.equal(h.calls.length,2); // original identity, then newly discovered alias
});
test('series verification accepts a series landing page instead of applying movie-only exclusions',async()=>{
 const h=harness();await h.api({...film,mediaType:'series'});assert.match(h.calls[0].config.systemInstruction,/TV SERIES/);assert.match(h.calls[0].config.systemInstruction,/barcha qismlari/);assert.match(h.calls[0].config.systemInstruction,/episode release year/);
 const movie=harness();await movie.api({...film,mediaType:'movie'});assert.match(movie.calls[0].config.systemInstruction,/input is a MOVIE/);
});
test('known local movie title and year are searched without invented aliases',async()=>{
 const h=harness();await h.api({...film,titleUz:'Mahalliy nom 2'});
 assert.ok(h.searchQueries.some(query=>query.includes('Mahalliy nom 2 2014 uzbek tilida')));
 assert.equal(h.queries(),9); // one combined request, two aliases only for four missing sites
});
test('later discovery can recover a failed text verification without an immediate identical visual fallback',async()=>{
 const h=harness({transientError:true});assert.equal((await h.api(film)).length,1);assert.equal(h.calls.length,2);
});
test('failed local lookup expands to other sources then rechecks selected sites',async()=>{
 const h=harness({recoverAlias:true});const result=await h.api({...film,titleUz:'UnhelpfulAlias'});
 assert.equal(result.length,1);
 assert.ok(h.searchQueries.some(query=>!query.startsWith('site:')));
 assert.ok(h.searchQueries.some(query=>query.startsWith('site:')&&query.includes('SupportedLocalName')));
 assert.ok(h.queries()<=21);
});
test('only verified indexed exact film links are returned; failure stays optional',async()=>{
 const h=harness();assert.deepEqual(await h.api(film),[{title:'Interstellar',url:valid,site:'uzmovi.net'}]);assert.ok(h.queries()<=10);
 for(const options of [{badYear:true},{wrongFilm:true},{unavailable:true}])assert.deepEqual(await harness(options).api(film),[]);
});
test('frames and site posters go directly to Gemini; inaccessible media falls back to page facts',async()=>{
 const frame={fileData:{fileUri:'https://r2.example/frame.jpg',mimeType:'image/jpeg'}};
 const h=harness({imageError:true});assert.equal((await h.api(film,[frame])).length,1);assert.equal(h.calls.length,2);
 assert.ok(h.calls[0].contents[0].parts.some(part=>part.fileData?.fileUri==='https://uzmovi.net/uploads/poster.jpg'));
 assert.ok(h.calls[0].contents[0].parts.some(part=>part.fileData?.fileUri===frame.fileData.fileUri));
 assert.ok(h.calls[1].contents[0].parts.every(part=>!part.fileData));
});
