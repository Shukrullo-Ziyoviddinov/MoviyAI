import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stripPageChrome} from '../dist/ai/utils/page-evidence.js';
import {movieFactOutput} from '../dist/ai/services/movie-fact-output.js';
import {verifiedDossier} from '../dist/ai/services/movie-dossier.js';
import {createUzbekPageSession} from '../dist/ai/services/uzbek-page-session.js';
import {movieFactContext,compactKnownFacts} from '../dist/ai/utils/helper-payload.js';

const page=id=>({url:`https://uzmovi.net/${id}.html`,title:'Interstellar Uzbek tilida',text:'Interstellar 2014 Christopher Nolan'});
const verdict=index=>({index,title:'Interstellar',sameFilm:true,yearConfirmed:true,identityEvidence:'Interstellar 2014 Christopher Nolan'});
test('cleaning removes marked ads/comments/related blocks but preserves all film prose and factual sidebars',()=>{
 const html='<h1>Film 2014</h1><div class="ads"><div>Advertisement</div>Buy now</div><nav>Menu</nav>'+
  '<article><p>Director Christopher Nolan. Country USA. IMDb 8.7/10.</p><aside>Budget $165 million</aside></article>'+
  '<section id="related-movies"><div>Other film 2025</div></section><div class="comments">Wrong fan claim</div>'+
  '<p class="actor-related">Cast and roles</p><div data-id="ads" title="class=\'ads\' >">Premiere 2014</div>';
 const clean=stripPageChrome(html);
 for(const fact of ['Film 2014','Christopher Nolan','Country USA','8.7/10','$165 million','Cast and roles','Premiere 2014'])assert.ok(clean.includes(fact));
 assert.doesNotMatch(clean,/Advertisement|Buy now|Other film 2025|Wrong fan claim|Menu/);
 assert.ok(clean.length<html.length/2);
});
test('malformed page blocks fall back to retained evidence; closed scripts do not erase following facts',()=>{
 assert.match(stripPageChrome('<div class="ads">truncated ad <p>Country USA'),/Country USA/);
 assert.match(stripPageChrome('<h1>Film</h1><script>bad()</script><p>Year 2014</p>'),/Year 2014/);
 assert.doesNotMatch(stripPageChrome('<h1>Film</h1><script>never closed evil data'),/evil/);
});
test('a rating-only response schema omits completed plot/cast fields without changing source validation',()=>{
 const output=movieFactOutput(['imdb']);assert.deepEqual(Object.keys(output.schema.shape),['imdb']);
 const raw=output.expand({imdb:{value:7.8,sourceIndexes:[0]}});
 const result=verifiedDossier(raw,[{title:'Exact Film',url:'https://www.imdb.com/title/tt12345/',snippet:'IMDb RATING 7.8/10'}]);
 assert.equal(result.imdb.value,7.8);assert.equal(result.synopsis.value,null);assert.deepEqual(result.cast,[]);
 const wrong=verifiedDossier(raw,[{title:'Other site',url:'https://example.com/film',snippet:'RATING 7.8/10'}]);assert.equal(wrong.imdb.value,null);
});
test('a rating lookup does not resend the completed plot but retains cast/director identity anchors',()=>{
 const known={synopsis:{value:'Verified translated film plot. '.repeat(100),sources:[{url:'https://example.com'}]},
  imdb:{value:null,sources:[]},directors:{value:['Director'],sources:[{url:'https://example.com'}]},cast:[{name:'Actor',originalName:'Actor',role:'Hero',sources:[{url:'https://example.com'}]}]};
 const payload=movieFactContext(known,['imdb']);
 assert.ok(payload.completedFields.includes('synopsis'));assert.equal(payload.completedFields.includes('imdb'),false);
 assert.equal(payload.synopsis,undefined);assert.equal(payload.cast[0].role,'Hero');assert.deepEqual(payload.directors.value,['Director']);
 assert.ok(JSON.stringify(payload).length<JSON.stringify(compactKnownFacts(known)).length/3);
 assert.ok(known.synopsis.value.length>1000);assert.equal(known.synopsis.sources.length,1);
});
test('page verification reuses positive/negative decisions and remaps original batch indices',async()=>{
 const session=createUzbekPageSession(async url=>page(url));let calls=0;
 const work=async pages=>{calls++;return pages.map((p,index)=>({...verdict(index),sameFilm:!p.url.endsWith('/b.html')}));};
 const first=await session.verify([page('a'),page('b')],{year:2014},work);
 const second=await session.verify([page('b'),page('c'),page('a')],{year:2014},work);
 assert.equal(calls,2);assert.equal(first[1].verdict.sameFilm,false);assert.equal(second[0].verdict.sameFilm,false);
 assert.equal(second[1].page.url,page('c').url);assert.equal(second[1].verdict.sameFilm,true);
 assert.equal(second[2].page.url,page('a').url);
 await session.verify([page('a')],{year:2015},work);assert.equal(calls,3);
 await session.verify([{...page('a'),text:'Changed evidence'}],{year:2014},work);assert.equal(calls,4);
});
test('parallel overlapping batches share decisions; failed or absent decisions stay retryable',async()=>{
 const session=createUzbekPageSession(async()=>null);let frames=0;
 const work=async pages=>{frames+=pages.length;await new Promise(resolve=>setTimeout(resolve,5));return pages.map((_,index)=>verdict(index));};
 await Promise.all([session.verify([page('a'),page('b')],'same',work),session.verify([page('b'),page('c')],'same',work)]);
 assert.equal(frames,3);
 let attempts=0;
 const failing=async()=>{attempts++;throw Error('provider unavailable');};
 await session.verify([page('retry')],'same',failing);
 const recovered=await session.verify([page('retry')],'same',async()=>{attempts++;return [verdict(0)];});
 assert.equal(attempts,2);assert.equal(recovered[0].verdict.sameFilm,true);
 await session.verify([page('missing')],'same',async()=>[]);
 const missing=await session.verify([page('missing')],'same',async()=>[verdict(0)]);assert.equal(missing[0].verdict.sameFilm,true);
});
test('page reads share successes, retry transient failures, and never cross lookup sessions',async()=>{
 let reads=0;const read=async()=>{reads++;return reads===1?null:page('a');};
 const a=createUzbekPageSession(read);await a.read('a');
 await Promise.all([a.read('a'),a.read('a')]);assert.equal(reads,2);
 await createUzbekPageSession(read).read('a');assert.equal(reads,3);
});
