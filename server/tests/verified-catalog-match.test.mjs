import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifiedCatalogMatch} from '../dist/ai/utils/verified-catalog-match.js';
import {resolveShortMovie} from '../dist/shorts/shorts-movie.js';
const link={title:'Film',url:'https://asilmedia.org/18751-film.html'};
const candidate={catalogId:8059,title:'Other Mommy',titleUz:'Begona ona',year:2026,sources:[],uzbekLinks:[link]};
const result={title:'Other Mommy',titleUz:'Begona ona',year:null,sources:[],uzbekLinks:[link]};
test('missing year accepts an exact named film page, not a bare title',()=>{
 assert.equal(verifiedCatalogMatch(result,candidate),true);
 assert.equal(verifiedCatalogMatch({...result,uzbekLinks:[]},candidate),false);
 assert.equal(verifiedCatalogMatch({...result,year:2025},candidate),false);
 assert.equal(verifiedCatalogMatch({...result,title:'Other Mommy 2',titleUz:null},candidate),false);
 assert.equal(verifiedCatalogMatch({...result,uzbekLinks:[{...link,url:'https://asilmedia.org/999-other.html'}]},candidate),false);
 assert.equal(verifiedCatalogMatch({...result,sources:[{title:'Film',url:'https://imdb.com/title/tt123/'}]},
  {...candidate,sources:[{title:'Film',url:'https://imdb.com/title/tt456/'}]}),false);
});
test('pending Shorts resolve the stored movie by the same film page without a year',async()=>{
 const deps={get:async()=>null,match:async()=>({status:'needs-research'}),candidates:async()=>[candidate]};
 assert.equal(await resolveShortMovie(result,deps),8059);
 assert.equal(await resolveShortMovie(result,{...deps,candidates:async()=>[candidate,{...candidate,catalogId:999}]}),null);
 assert.equal(await resolveShortMovie(result,{...deps,match:async()=>({status:'conflict'})}),null);
});
