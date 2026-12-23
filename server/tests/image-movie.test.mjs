import * as operationHelpers from '../dist/ai/utils/chat-operation.js';
import * as usageHelpers from '../dist/ai/utils/ai-usage.js';
import * as payloadHelpers from '../dist/ai/utils/helper-payload.js';
import * as factOutputs from '../dist/ai/services/movie-fact-output.js';
import {verifiedCatalogMatch} from '../dist/ai/utils/verified-catalog-match.js';
import {moviePosterQuery} from '../dist/ai/utils/movie-poster-query.js';
import * as evidencePolicy from '../dist/ai/utils/video-evidence-query.js';
import * as videoPolicy from '../dist/ai/utils/video-recognition-policy.js';
import * as animationPolicy from '../dist/ai/utils/animation-discovery.js';
const serviceFunction=(...args)=>new Function('verifiedCatalogMatch','moviePosterQuery','readMovieSource',...Object.keys(evidencePolicy),...Object.keys(factOutputs),...Object.keys(usageHelpers),...Object.keys(payloadHelpers),...Object.keys(videoPolicy),...Object.keys(animationPolicy),...Object.keys(operationHelpers),...args).bind(null,verifiedCatalogMatch,moviePosterQuery,async()=>null,...Object.values(evidencePolicy),...Object.values(factOutputs),...Object.values(usageHelpers),...Object.values(payloadHelpers),...Object.values(videoPolicy),...Object.values(animationPolicy),...Object.values(operationHelpers));

test('short clip analysis observes frames before naming the movie without adding provider calls',async()=>{
 const h=harness({matchOverride:{visualFit:'consistent'}});
 await h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/short',durationSeconds:46.122}],undefined,undefined,'brief');
 assert.equal(h.calls.length,2);assert.equal(h.searches(),1);
 assert.ok(h.calls.every(call=>call.model==='gpt-6.2-sol'));
 for(const call of h.calls)assert.equal(call.contents[0].parts[0].videoMetadata.fps,2);
 assert.equal(Object.keys(h.calls[0].config.responseJsonSchema.properties)[0],'moments');
 assert.match(h.calls[0].config.systemInstruction,/Observations must be literal/);
 assert.match(h.calls[1].config.systemInstruction,/inspect the video independently/);
 assert.doesNotMatch(h.calls[0].config.systemInstruction,/Shang.Chi|Ten Rings|Creation of the Gods/);
});
test('source fact extraction uses the helper while recognition and identity keep Sol',async()=>{
 const h=harness();await h.findMovieFromImages('Interstellar 2014',[]);
 const facts=h.calls.filter(call=>call.config.maxOutputTokens===6000);
 assert.ok(facts.length>0);assert.ok(facts.every(call=>call.model==='gpt-6-luna'));
 assert.ok(h.calls.filter(call=>call.config.maxOutputTokens!==6000).every(call=>call.model==='gpt-6.2-sol'));
});

test('fresh recheck does not return the stored database match or publish the rejected identity',async()=>{
 const cached={catalogId:8001,title:'Old film',year:2014,details:{countries:{value:['USA']},genres:{value:['Drama']},runtimeMinutes:{value:100},synopsis:{value:'plot'},directors:{value:['Director']},cast:[]},posters:[]};
 const h=harness({cachedMovie:cached,fresh:true});
 await operationHelpers.runChatOperation({signal:AbortSignal.timeout(1000),checkpoints:{},save:async()=>{},freshRecognition:true},async()=>{
  const answer=await h.findMovieFromImages('Find',[]);assert.ok(h.searches()>0);assert.notEqual(answer.movie?.catalogId,8001);
 });
 const blocked=harness();
 await assert.rejects(()=>operationHelpers.runChatOperation({signal:AbortSignal.timeout(1000),checkpoints:{},save:async()=>{},freshRecognition:true,rejectedMovie:{title:'Interstellar',year:2014}},()=>blocked.findMovieFromImages('Find',[])),error=>chatFailureCode(error)==='identity_unconfirmed');
});
import {isDailyProviderQuota,PROVIDER_RETRY_DELAYS,waitForProviderRetry} from '../dist/ai/utils/provider-retry.js';
import {hasCoreMovieFacts} from '../dist/ai/services/movie-source-research.service.js';
import {briefMovieResponse} from '../dist/ai/services/movie-brief.service.js';
import {ChatFailure,chatFailureCode} from '../dist/ai/types/chat-progress.types.js';
import {videoEndOffset} from '../dist/ai/utils/video-offset.js';
import {uzbekReleaseTitle} from '../dist/ai/services/uzbek-movie.service.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { dossierSchema, verifiedDossier, emptyDossier, renderMovieDossier } from '../dist/ai/services/movie-dossier.js';

const source = readFileSync(new URL('../dist/ai/services/image-movie.service.js', import.meta.url), 'utf8')
  .replace(/^import .*;$/gm, '').replace(/\bexport /g, '');
function harness({ searchResponses=null, frameAssessments=null, sourceDiscoveryLead=null, animationClues=null, fresh=false, searchable = true, badSource = false, posterError = false, detailError = false, evidenceError = false, wrongRatingSource = false, manyPosters = false, cachedMovie = null, cachedLater = null, verifyCache = true, cacheOverride = {}, clueOverride = {}, matchOverride = {}, reconciledReview = null, reviewMatch = null, reviewFrames = null, recoveryMatch = null, recoveryError = false, failures = {}, retryWait } = {}) {
  const answers = [
    { query: 'Interstellar 2014 movie', clues: ['Spacesuit', 'Interstellar title'],visualMedium:'unknown',searchAnchors:[],recoveryQuery:'',actorHypotheses:[],moments:searchable?[{seconds:1,observation:'Astronauts travel through a wormhole to save humanity',dialogue:null}]:[],sceneQuery:searchable?'astronauts wormhole save humanity movie':'', searchable, titles:['Interstellar'],year:2014,language:'uz',...clueOverride },
    ...(animationClues?[animationClues]:[]),
    ...(cachedMovie && !fresh ? [{id:verifyCache?cachedMovie.catalogId:null,confidence:verifyCache?'high':'low',...cacheOverride}] : []),
    { matched: searchable, title: 'Interstellar', titleUz: null, titleRu: null, year: 2014, confidence: 'high',
      answer: searchable ? 'Interstellar (2014). Siz izlagan kino shumi?' : 'Boshqa kadr yuboring.', sourceIndexes: badSource ? [9] : [0], language:'uz',visualFit:'consistent',evidence:[{momentIndex:0,sourceIndex:0,sourceQuote:'Astronauts travel through a wormhole to save humanity.',explanation:'The observed wormhole mission matches this plot.',distinctive:true}],...matchOverride },
    ...(recoveryMatch?[recoveryMatch]:[]), ...(reviewMatch?[reviewMatch]:[]), ...(reconciledReview?[reconciledReview]:[]),
    {productionYears:{value:'2013',sourceIndexes:[1]},countries:{value:['AQSH'],sourceIndexes:[1]},genres:{value:['Ilmiy fantastika'],sourceIndexes:[1]},runtimeMinutes:{value:169,sourceIndexes:[1]},ageRating:{value:'PG-13 (US)',sourceIndexes:[1]},synopsis:{value:'Kosmik sayohat haqida film.',sourceIndexes:[1]},directors:{value:['Christopher Nolan'],sourceIndexes:[0]},budget:{value:'USD 165 million',sourceIndexes:[2]},boxOffice:{value:'USD 700 million',sourceIndexes:[2]},imdb:{value:8.7,sourceIndexes:[0]},kinopoisk:{value:8.6,sourceIndexes:wrongRatingSource?[0]:[3]},characters:[],cast:['Matthew McConaughey','Anne Hathaway','Jessica Chastain','Michael Caine','Mackenzie Foy'].map(name=>({name,originalName:name,role:'Role',sourceIndexes:[0]}))},
  ];
  let lookups=0; let searches = 0, posters = 0;const calls=[],searchQueries=[],retryDelays=[];
  class OpenAIProvider { models = { generateContent: async request => {calls.push(request);if(request.config.responseJsonSchema.properties.discoveryLead&&!request.config.responseJsonSchema.properties.title)return {text:JSON.stringify({discoveryLead:sourceDiscoveryLead})};if(failures[calls.length])throw Object.assign(Error('provider failed'),{status:failures[calls.length]});if(detailError&&calls.length===3)throw Error('dossier unavailable');let answer=request.config.responseJsonSchema.properties.candidateChecks&&frameAssessments?frameAssessments.shift():answers.shift();if(request.config.responseJsonSchema.properties.candidateChecks&&!answer?.candidateChecks)answer={...answer,candidateChecks:[],mediaOrigin:'unknown'};return { text: JSON.stringify(answer) };} }; }
  class AiServiceError extends Error {}
  const searchWeb = async query => {
    searches++;searchQueries.push(query);
    if(searchResponses?.length)return searchResponses.shift();
    if(query==='Korean organ transplant recipients superpowers movie'||query==='Korean organ transplant recipients superpowers movie film'){if(recoveryError)throw Error('search failed');return {organic:[{title:'Hi-Five (2025)',link:'https://example.com/hi-five',snippet:'Organ recipients develop superpowers in a Korean film.'}]};}
    if(evidenceError&&searches>2)throw Error('search unavailable');
    if(query.includes('site:kinopoisk'))return {organic:[{title:'Interstellar (2014)',link:'https://www.kinopoisk.ru/film/258687/',snippet:'Rating 8.6/10'}]};
    if(query.includes('production budget'))return {organic:[{title:'Interstellar finances',link:'https://www.the-numbers.com/movie/Interstellar',snippet:'Production budget USD 165 million, worldwide box office USD 700 million.'}]};
    if(query.includes('film production')||query.includes('director plot'))return {organic:[{title:'Interstellar (2014)',link:'https://en.wikipedia.org/wiki/Interstellar_(film)',snippet:'2013 production, 169 minutes, USA, Science fiction. PG-13. Space journey.'}]};
    return {organic:[{title:'Interstellar (2014)',link:'https://www.imdb.com/title/tt0816692/',snippet:query.includes('IMDb rating')?'IMDb RATING 8.7/10':query.includes('top 5 cast')?'Matthew McConaughey, Anne Hathaway, Jessica Chastain, Michael Caine, Mackenzie Foy.':'Directed by Christopher Nolan. Astronauts travel through a wormhole to save humanity.'}]};
  };
  const searchImages = async (_query, options) => { posters++; if(options.num===15)throw Object.assign(Error('Unsupported Serper image result count'),{status:400}); if (posterError) throw Error('unavailable'); return { images: manyPosters ? [{imageUrl:'https://example.com/tiny.jpg',imageWidth:80,imageHeight:100},{imageUrl:'https://example.com/wrong.jpg',title:'Interstellar 2025'},...Array.from({length:10},(_,index)=>({imageUrl:'https://example.com/poster-'+index+'.jpg',title:'Interstellar 2014',imageWidth:1000,imageHeight:1500})),{imageUrl:'https://example.com/poster-0.jpg'}] : [
    { imageUrl: 'https://example.com/poster.jpg', link: 'https://example.com/movie' }, { imageUrl: 'http://127.0.0.1/private' },
  ] }; };
  const api = serviceFunction('videoReviewFrames','isDailyProviderQuota','PROVIDER_RETRY_DELAYS','waitForProviderRetry','videoEndOffset','ChatFailure','chatFailureCode','briefMovieResponse','selectWorkingPosters','hasCoreMovieFacts','researchMovieSources','MOVIE_FACT_INSTRUCTION','uzbekReleaseTitle', 'OpenAIProvider', 'z', 'AI_CONFIG', 'AiServiceError', 'searchWeb', 'searchImages', 'dossierSchema', 'verifiedDossier', 'emptyDossier', 'renderMovieDossier', 'findMovieTrailer', 'findUzbekMovieLinks', 'findCatalogChatCandidates', source + '\nreturn {findMovieFromImages,publicHttpsUrl};')
    (reviewFrames??(async()=>[]),isDailyProviderQuota,PROVIDER_RETRY_DELAYS,async(delay,signal)=>{retryDelays.push(delay);if(retryWait)await retryWait(delay,signal);signal.throwIfAborted();},videoEndOffset,ChatFailure,chatFailureCode,briefMovieResponse,async candidates=>candidates.slice(0,2),hasCoreMovieFacts,async(film,sources,details,extract)=>{
 const evidence=[...sources];
 for(const query of ['film production','production budget','site:kinopoisk','IMDb rating']){try{for(const item of (await searchWeb(query)).organic??[]){const previous=evidence.find(source=>source.url===item.link);if(previous)previous.snippet+=' '+item.snippet;else evidence.push({title:item.title,url:item.link,snippet:item.snippet});}}catch{}}
 return extract(evidence,details);
 },'Extract only sourced facts',uzbekReleaseTitle, OpenAIProvider, z, { apiKey: 'test', models: { image: 'gpt-6.2-sol',video:'gpt-6.2-sol',helper:'gpt-6-luna' } }, AiServiceError, searchWeb, searchImages, dossierSchema, verifiedDossier, emptyDossier, renderMovieDossier, async()=>({videoId:'zSWdZVtXT7E',url:'https://www.youtube.com/watch?v=zSWdZVtXT7E',title:'Interstellar trailer',channel:'Warner Bros.',kind:'trailer'}),async()=>[{title:'Interstellar Uzbek',url:'https://uzmovi.net/123-interstellar.html',site:'uzmovi.net'}], async()=>++lookups===1?(cachedMovie?[cachedMovie]:[]):cachedLater?[cachedLater]:[]);
  return { ...api,findMovieFromImages:(text,images,onDelta,signal,mode='full',onProgress)=>api.findMovieFromImages(text,images,onDelta,signal,mode,onProgress), calls, searchQueries, retryDelays, searches: () => searches, posters: () => posters };
}
function completeDossier(){const d=emptyDossier(),sources=[{title:'Verified film',url:'https://example.com/film'}];for(const key of ['countries','genres','directors'])d[key]={value:['Known'],sources};d.runtimeMinutes={value:100,sources};d.synopsis={value:'Known plot',sources};d.cast=[{name:'Actor',originalName:'Actor',role:'Hero',sources}];return d;}
const images = [{ mimeType: 'image/jpeg', data: Buffer.from([255, 216, 255]) }];

test('animation character hints preserve independent visual verification and reuse extracted frames',async()=>{
 let extracted=0;
 const h=harness({clueOverride:{visualMedium:'animation',sceneQuery:'animated short film snow scene',searchAnchors:['animated short film snowy setting']},
  animationClues:{visualStyle:'Shaded drawing',characterDescriptions:['Distinctive face'],hypotheses:[{title:'Example Film',character:'Example Character',confidence:'high',visibleSupport:'Distinctive face, hair and clothing.'}],characterQuery:'animated man snow'},
  matchOverride:{matched:false,sourceIndexes:[],evidence:[]},reviewFrames:async()=>{extracted++;return [{inlineData:{mimeType:'image/jpeg',data:'test'}}];}});
 await assert.rejects(()=>h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
 assert.equal(extracted,1);assert.equal(h.searches(),2);assert.equal(h.posters(),0);
 assert.equal(h.searchQueries[0],'animated film snow scene');
 assert.equal(h.searchQueries[1],'"Example Film" Example Character animated film character');
});

test('animation discovery uses the same Flash model without a duplicate fallback',async()=>{
 const unknown={visualStyle:'Unknown drawing',characterDescriptions:['A visible face'],hypotheses:[],characterQuery:'animated man in snow'};
 for(const hint of [unknown,{...unknown,characterDescriptions:['x'.repeat(251)]}]){
  const h=harness({clueOverride:{visualMedium:'animation',sceneQuery:'animated winter scene'},animationClues:hint,
   matchOverride:{matched:false,sourceIndexes:[],evidence:[]},reviewFrames:async()=>[{inlineData:{mimeType:'image/jpeg',data:'test'}}]});
  await assert.rejects(()=>h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
  assert.equal(h.calls.filter(call=>call.config.systemInstruction===animationPolicy.ANIMATION_DISCOVERY_POLICY).length,1);
  assert.ok(h.calls.every(call=>call.model==='gpt-6.2-sol'));assert.equal(h.posters(),0);
 }
});

test('literal anchors keep the second search independent from a conflicting first title',async()=>{
 const h=harness({clueOverride:{searchAnchors:['unusual medical procedure','specific hiding place'],sceneQuery:'observed action movie'},
  matchOverride:{visualFit:'conflicting'}});
 await assert.rejects(()=>h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
 assert.equal(h.searchQueries[1],'unusual medical procedure specific hiding place movie scene');
 assert.equal(h.searches(),2);assert.equal(h.posters(),0);
 assert.doesNotMatch(h.searchQueries[1],/Interstellar|2014|plot synopsis/);
});

test('an untitled sourced scene lead uses the existing second search without publishing a guess',async()=>{
 const quote='Astronauts travel through a wormhole to save humanity.';
 const h=harness({clueOverride:{searchAnchors:['generic journey','space travel'],sceneQuery:'space travel movie'},
  matchOverride:{matched:false,title:'',sourceIndexes:[],evidence:[],discoveryLead:{sourceIndex:0,momentIndex:0,sourceQuote:quote}}});
 await assert.rejects(()=>h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
 assert.equal(h.searches(),2);assert.equal(h.searchQueries[1],quote+' film title');assert.equal(h.posters(),0);
});

test('an uncertain visual verdict cannot suppress independent source-only search planning',async()=>{
 const quote='Astronauts travel through a wormhole to save humanity.';
 const h=harness({clueOverride:{searchAnchors:['generic journey','space travel'],sceneQuery:'space travel movie'},sourceDiscoveryLead:{sourceIndex:0,momentIndex:0,sourceQuote:quote},
  matchOverride:{matched:false,title:'',sourceIndexes:[],evidence:[],discoveryLead:null}});
 await assert.rejects(()=>h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
 assert.equal(h.searches(),2);assert.equal(h.searchQueries[1],quote+' film title');assert.equal(h.posters(),0);
 const retrieval=h.calls.find(call=>call.config.responseJsonSchema.properties.discoveryLead&&!call.config.responseJsonSchema.properties.title);
 assert.ok(retrieval);assert.equal(retrieval.contents[0].parts.some(part=>part.fileData||part.inlineData),false);
});

function frameVerdict(patch={}){
 return {candidateChecks:[{title:'Interstellar',year:2014,sceneFit:'consistent',sceneConfidence:'high',sourceIndexes:[0],observedMatch:'Wormhole rescue mission',contradictions:[],evidenceIndexes:[0]}],
 mediaOrigin:'edited',matched:true,title:'Interstellar',titleUz:null,titleRu:null,year:2014,confidence:'high',language:'uz',answer:'Found',sourceIndexes:[0],visualFit:'consistent',
 evidence:[{momentIndex:0,sourceIndex:0,sourceQuote:'Astronauts travel through a wormhole to save humanity.',explanation:'The observed wormhole mission matches this plot.',distinctive:true}],...patch};
}
const testFrames=[{inlineData:{mimeType:'image/jpeg',data:'test'}}];

test('a sourced frame match finishes in two provider calls even when the actor suggested the same title',async()=>{
 let extracted=0;
 const h=harness({clueOverride:{actorHypotheses:[{name:'Actor Example',confidence:'high'}]},frameAssessments:[frameVerdict()],reviewFrames:async()=>{extracted++;return testFrames;}});
 const result=await h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief');
 assert.equal(result.movie.title,'Interstellar');assert.equal(extracted,1);assert.equal(h.searches(),1);assert.equal(h.calls.length,2);
 assert.ok(h.calls[0].contents[0].parts.some(part=>part.fileData));
 assert.ok(h.calls[1].contents[0].parts.some(part=>part.inlineData));
 assert.equal(h.calls[1].contents[0].parts.some(part=>part.fileData),false);
});

test('an already recognized animation skips the duplicate character-discovery call',async()=>{
 const h=harness({clueOverride:{visualMedium:'animation',titleIsGuess:false},frameAssessments:[frameVerdict()],reviewFrames:async()=>testFrames});
 const result=await h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief');
 assert.equal(result.movie.title,'Interstellar');assert.equal(h.calls.length,2);assert.equal(h.searches(),1);
 assert.equal(h.calls.some(call=>call.config.systemInstruction===animationPolicy.ANIMATION_DISCOVERY_POLICY),false);
});

test('an incorrect actor-based title is rejected by frames before any result is published',async()=>{
 const rejected=frameVerdict({matched:false,visualFit:'conflicting',evidence:[],candidateChecks:[{...frameVerdict().candidateChecks[0],sceneFit:'conflicting',contradictions:['Different action in the actual frames.'],evidenceIndexes:[]}]});
 const h=harness({clueOverride:{actorHypotheses:[{name:'Wrong Actor',confidence:'high'}]},frameAssessments:[rejected,rejected],reviewFrames:async()=>testFrames});
 await assert.rejects(()=>h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
 assert.equal(h.searches(),2);assert.equal(h.calls.length,3);assert.equal(h.posters(),0);
});

test('one recovery search reuses the extracted frames without a third visual review',async()=>{
 let extracted=0;
 const rejected=frameVerdict({matched:false,title:'',sourceIndexes:[],evidence:[],candidateChecks:[]});
 const h=harness({frameAssessments:[rejected,frameVerdict()],reviewFrames:async()=>{extracted++;return testFrames;}});
 const result=await h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief');
 assert.equal(result.movie.title,'Interstellar');assert.equal(extracted,1);assert.equal(h.searches(),2);
 assert.equal(h.calls.filter(call=>call.config.responseJsonSchema.properties.candidateChecks).length,2);
});

test('stop during early frame extraction cancels before any verification request',async()=>{
 const controller=new AbortController();
 const h=harness({reviewFrames:async()=>{controller.abort(new DOMException('Stopped','AbortError'));throw controller.signal.reason;}});
 await assert.rejects(()=>h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,controller.signal,'brief'),e=>e.name==='AbortError');
 assert.equal(h.calls.length,1);assert.equal(h.posters(),0);
});

test('a valid per-candidate scene match is accepted without repairing a contradictory final label',async()=>{
 const assessment=frameVerdict({matched:false,title:'',confidence:'low',visualFit:'uncertain',mediaOrigin:'synthetic'});
 const h=harness({frameAssessments:[assessment],reviewFrames:async()=>testFrames});
 assert.equal((await h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief')).movie.title,'Interstellar');
 assert.equal(h.calls.length,2);assert.equal(h.searches(),1);
});

test('weak, conflicting or ambiguous per-candidate evidence never publishes a positive label',async()=>{
 const candidate=frameVerdict().candidateChecks[0];
 for(const patch of [{sceneConfidence:'medium'},{sceneFit:'conflicting'},{contradictions:['Different action']},{sourceIndexes:[9]},{evidenceIndexes:[9]}]){
  const bad=frameVerdict({candidateChecks:[{...candidate,...patch}]});
  const h=harness({frameAssessments:[bad,bad,bad],reviewFrames:async()=>testFrames});
  await assert.rejects(()=>h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
  assert.equal(h.posters(),0);assert.equal(h.searches(),2);
  assert.ok(h.calls.filter(call=>call.config.systemInstruction.includes('Resolve an internally inconsistent identity assessment ONCE')).length<=1);
 }
});

test('a title-only quote gets at most one repair, without buying another search',async()=>{
 const assessment=frameVerdict();const bad=frameVerdict({evidence:[{...assessment.evidence[0],sourceQuote:'Interstellar (2014)'}]});
 const h=harness({frameAssessments:[bad,assessment],reviewFrames:async()=>testFrames});
 assert.equal((await h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief')).movie.title,'Interstellar');
 assert.equal(h.calls.length,3);assert.equal(h.searches(),1);
 assert.ok(h.calls.at(-1).config.systemInstruction.includes('A bare film title or actor name is invalid'));
});

test('a failed recovery provider call reports its real cause instead of an identity failure',async()=>{
 const rejected=frameVerdict({matched:false,candidateChecks:[],evidence:[]});
 const h=harness({frameAssessments:[rejected],reviewFrames:async()=>testFrames,failures:{3:503,4:503,5:503}});
 await assert.rejects(()=>h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:40}],undefined,undefined,'brief'),e=>e.failureCode==='provider_unavailable');
 assert.equal(h.posters(),0);
});

test('503 retries only the failed identity call with 2s and 5s backoff',async()=>{
 const h=harness({failures:{2:503,3:503}});
 const result=await h.findMovieFromImages('Find',images,undefined,undefined,'brief');
 assert.equal(result.movie.title,'Interstellar');
 assert.deepEqual(h.retryDelays,[2000,5000]);
 assert.equal(h.calls.length,4);
 assert.equal(h.calls[1].config.systemInstruction,h.calls[2].config.systemInstruction);
 assert.equal(h.calls[2].config.systemInstruction,h.calls[3].config.systemInstruction);
 assert.notEqual(h.calls[0].config.systemInstruction,h.calls[1].config.systemInstruction);
 assert.equal(h.searches(),2);
});

test('persistent 503 stops after three attempts and non-transient errors do not retry',async()=>{
 const h=harness({failures:{1:503,2:503,3:503}});
 await assert.rejects(()=>h.findMovieFromImages('Find',images),e=>e.failureCode==='provider_unavailable');
 assert.equal(h.calls.length,3);assert.deepEqual(h.retryDelays,[2000,5000]);assert.equal(h.searches(),0);
 const invalid=harness({failures:{1:400}});
 await assert.rejects(()=>invalid.findMovieFromImages('Find',images));
 assert.equal(invalid.calls.length,1);assert.deepEqual(invalid.retryDelays,[]);
});

test('shared deadline expiring during backoff prevents another provider request',async()=>{
 const controller=new AbortController();
 const h=harness({failures:{1:503},retryWait:async()=>controller.abort(new DOMException('Deadline','TimeoutError'))});
 await assert.rejects(()=>h.findMovieFromImages('Find',images,undefined,controller.signal),e=>e.failureCode==='timeout');
 assert.equal(h.calls.length,1);assert.equal(h.searches(),0);
});

test('real retry wait is interrupted by the caller deadline',async()=>{
 const controller=new AbortController();
 const waiting=waitForProviderRetry(5000,controller.signal);
 controller.abort(new DOMException('Deadline','TimeoutError'));
 await assert.rejects(waiting,e=>e.name==='AbortError');
});
test('media stage callbacks correspond to actual calls and finish with answer preparation',async()=>{
 const h=harness(),stages=[];await h.findMovieFromImages('Find',images,undefined,undefined,'brief',stage=>stages.push(stage));
 assert.equal(stages[0],'analyzing_image');for(const stage of ['searching','verifying','uzbek_links','posters'])assert.ok(stages.includes(stage),stage);assert.equal(stages.at(-1),'preparing');
});
test('brief media search finishes after identification without dossier, trailer or portrait generation',async()=>{
 const h=harness();const result=await h.findMovieFromImages('kinoni top',images,undefined,undefined,'brief');
 assert.equal(h.calls.length,2);assert.equal(result.movie.presentation,'brief');assert.equal(result.movie.details.cast.length,0);assert.equal(result.movie.trailer,null);assert.equal(result.movie.sourceResearchComplete,false);assert.equal(result.movie.uzbekLinks.length,1);assert.ok(result.movie.posters.length);assert.doesNotMatch(result.text,/Asosiy aktyorlar|Asosiy qahramonlar/);
});
test('video requests pass signed R2 fileData and sampling metadata directly to the video model',async()=>{
 const h=harness(),fileUri='https://r2.example/private-video?signature=test';
 const result=await h.findMovieFromImages('Find movie',[{mimeType:'video/mp4',fileUri,durationSeconds:120}]);
 assert.equal(result.movie.title,'Interstellar');
 for(const call of h.calls.slice(0,2)){const part=call.contents[0].parts[0];assert.equal(part.fileData.fileUri,fileUri);assert.equal(part.fileData.mimeType,'video/mp4');assert.equal(part.inlineData,undefined);assert.equal(part.videoMetadata.endOffset,'120s');assert.equal(part.videoMetadata.fps,1);}
});
test('real fractional MP4 duration is normalized on every Gemini video request',async()=>{
 const h=harness(),durationSeconds=42.63111111111111;
 await h.findMovieFromImages('Find movie',[{mimeType:'video/mp4',fileUri:'https://r2.example/video?signature=test',durationSeconds}],undefined,undefined,'brief');
 for(const call of h.calls.slice(0,2))assert.equal(call.contents[0].parts[0].videoMetadata.endOffset,'42.631111111s');
});
test('named text lookup produces verified movie data and Uzbek links without an uploaded image',async()=>{
 const h=harness();const result=await h.findMovieFromImages('Interstellar 2014 kinosini top',[]);
 assert.equal(result.movie.title,'Interstellar');assert.equal(result.movie.uzbekLinks[0].site,'uzmovi.net');
 assert.ok(h.searches()>0);assert.ok(!h.calls[0].contents[0].parts.some(part=>part.fileData||part.inlineData));
});
test('verified database movie returns stored details and media with zero Serper calls',async()=>{
 const cachedMovie={catalogId:8001,title:'Interstellar',titleUz:'Interstellar',titleRu:null,year:2014,confidence:'high',sources:[],posters:[{url:'https://media.example/stored.jpg',sourceUrl:null}],details:completeDossier(),catalogPortraits:[{kind:'actor',label:'Actor',imageUrl:'https://media.example/actor.jpg',sourceUrl:null}]};
 for(const fact of Object.values(cachedMovie.details))if(fact&&typeof fact==='object'&&'sources'in fact)fact.sources=[];
 const h=harness({cachedMovie});const result=await h.findMovieFromImages('Find',images);
 assert.equal(result.movie,cachedMovie);assert.equal(h.searches(),0);assert.equal(h.posters(),0);assert.equal(h.calls.length,2);
});
test('an incomplete cached movie continues sourced research instead of returning a blank dossier',async()=>{
 const cachedMovie={catalogId:8007,title:'Interstellar',titleUz:null,titleRu:null,year:2014,details:emptyDossier()};
 const h=harness({cachedMovie});const result=await h.findMovieFromImages('Find',images);
 assert.equal(result.movie.catalogId,undefined);assert.ok(h.searches()>0);assert.equal(result.movie.details.cast.length,5);
});

test('published movies without cast and series with unknown runtime still use the database fast path',async()=>{
 for(const mediaType of ['movie','series']){
  const details=completeDossier();details.cast=[];if(mediaType==='series')details.runtimeMinutes={value:null,sources:[]};
  const cachedMovie={catalogId:8010,title:'Interstellar',titleUz:'Interstellar',titleRu:null,year:2014,mediaType,confidence:'high',sources:[],posters:[{url:'https://media.example/stored.jpg',sourceUrl:null}],details};
  const h=harness({cachedMovie});const result=await h.findMovieFromImages('Find',images);
  assert.equal(result.movie,cachedMovie);assert.equal(h.searches(),0);assert.equal(h.posters(),0);
 }
});
test('uncertain database candidate continues normal web discovery',async()=>{
 const cachedMovie={catalogId:8001,title:'Wrong version',year:2014,details:emptyDossier()};
 const h=harness({cachedMovie,verifyCache:false});const result=await h.findMovieFromImages('Find',images);
 assert.equal(result.movie.title,'Interstellar');assert.equal(result.movie.catalogId,undefined);assert.equal(h.searches(),6);
});
test('image clues drive search and only supplied sources/posters are returned', async () => {
  const h = harness(), result = await h.findMovieFromImages('Bu qaysi kino?', images);
  assert.equal(result.model, 'gpt-6.2-sol'); assert.equal(h.searches(), 6); assert.equal(h.posters(), 1);
  assert.equal(result.movie.title, 'Interstellar'); assert.equal(result.movie.titleUz, 'Interstellar'); assert.equal(result.movie.uzbekLinks[0].site,'uzmovi.net');
  assert.equal(result.movie.sources[0].url, 'https://www.imdb.com/title/tt0816692/'); assert.equal(result.movie.posters.length, 1);
  assert.ok(result.movie.identitySources.some(source=>source.url==='https://www.imdb.com/title/tt0816692/'));
});
test('unrecognizable images request more evidence without unnecessary searches', async () => {
  const h = harness({ searchable: false });await assert.rejects(()=>h.findMovieFromImages('Find movie', images),error=>error.failureCode==='insufficient_evidence');
  assert.equal(h.searches(), 0); assert.equal(h.posters(), 0);
});

test('unknown video title still searches observed scene despite searchable=false',async()=>{
 const h=harness({searchable:false,clueOverride:{query:'',titles:[],sceneQuery:'young woman finds couple in apartment doorway'},matchOverride:{matched:false,sourceIndexes:[]}});
 await assert.rejects(()=>h.findMovieFromImages('Find movie',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:44}]),error=>error.failureCode==='identity_unconfirmed');
 assert.equal(h.searchQueries[0],'young woman finds couple in apartment doorway movie scene');
 assert.equal(h.searches(),1);assert.equal(h.posters(),0);
});

test('video dialogue query preserves original words and sends timed observations to verification',async()=>{
 const moments=[{seconds:12,observation:'Woman opens a door',dialogue:'Why are you in my apartment?'}];
 const h=harness({searchable:false,clueOverride:{query:'',titles:[],moments},matchOverride:{matched:false,sourceIndexes:[]}});
 await assert.rejects(()=>h.findMovieFromImages('Find movie',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:44}]),error=>error.failureCode==='identity_unconfirmed');
 assert.equal(h.searchQueries[0],'"Why are you in my apartment?" movie film');
 const payload=JSON.parse(h.calls[1].contents[0].parts.at(-1).text);
 assert.deepEqual(payload.moments,[{momentIndex:0,...moments[0]}]);
 assert.ok(h.calls[0].config.systemInstruction.includes('Never invent, paraphrase, translate or reconstruct dialogue'));
});

test('out of clip timestamps retain search descriptions but cannot authorize an identity',async()=>{
 const h=harness({searchable:false,clueOverride:{query:'',titles:[],moments:[{seconds:90,observation:'Unobserved scene',dialogue:null}]}});
 await assert.rejects(()=>h.findMovieFromImages('Find movie',[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:44}]),error=>error.failureCode==='identity_unconfirmed');
 assert.equal(h.searches(),2);assert.equal(h.posters(),0);
 const payload=JSON.parse(h.calls[1].contents[0].parts.at(-1).text);
 assert.deepEqual(payload.moments,[]);assert.deepEqual(payload.untimedObservations,['Unobserved scene']);
});
test('unsupported model match cannot be presented as a verified movie', async () => {
  const h = harness({ badSource: true });await assert.rejects(()=>h.findMovieFromImages('Find movie', images),error=>error.failureCode==='identity_unconfirmed');assert.equal(h.posters(),0);
});
test('poster failure keeps a sourced identification usable', async () => {
  const result = await harness({ posterError: true }).findMovieFromImages('Find movie', images);
  assert.equal(result.movie.title, 'Interstellar'); assert.equal(result.movie.posters.length, 0);
});
test('unsafe source/image URLs are rejected', () => {
  const h = harness();
  for (const url of ['javascript:alert(1)', 'http://example.com', 'https://127.0.0.1/x', 'https://10.0.0.1/x', 'https://user:pass@example.com/x']) assert.equal(h.publicHttpsUrl(url), null);
});

test('signed R2 URLs are passed to Gemini as fileData without inline image bytes',async()=>{
 const h=harness();const fileUri='https://r2.example/frame?signature=test';await h.findMovieFromImages('Find',[{mimeType:'image/jpeg',fileUri}]);
 assert.equal(h.calls.length,3);for(const call of h.calls.slice(0,2)){const part=call.contents[0].parts[0];assert.equal(part.fileData.fileUri,fileUri);assert.equal(part.inlineData,undefined);}
});

test('dossier includes supported facts, five actors and both official ratings',async()=>{
 const h=harness(),result=await h.findMovieFromImages('Find',images);
 assert.equal(result.movie.details.cast.length,5);assert.equal(result.movie.details.runtimeMinutes.value,169);
 assert.equal(result.movie.details.imdb.value,8.7);assert.equal(result.movie.details.kinopoisk.value,8.6);
 assert.equal(result.movie.details.budget.value,'USD 165 million');assert.doesNotMatch(result.text,/Budjet/);assert.match(result.text,/Matthew McConaughey/);assert.match(result.text,/Siz izlagan kino shumi/);
 const evidence=JSON.parse(h.calls[2].contents[0].parts[0].text).sources;assert.match(evidence[0].snippet,/Directed by/);assert.match(evidence[0].snippet,/8.7/);
});
test('ratings from the wrong site are suppressed',async()=>{
 const result=await harness({wrongRatingSource:true}).findMovieFromImages('Find',images);assert.equal(result.movie.details.kinopoisk.value,null);assert.doesNotMatch(result.text,/8\.6 \/ 10/);
});
test('optional dossier and evidence failures keep identification and mark missing facts',async()=>{
 for(const options of [{detailError:true},{evidenceError:true}]){
 const result=await harness(options).findMovieFromImages('Find',images);assert.equal(result.movie.title,'Interstellar');assert.match(result.text,/Siz izlagan kino shumi/);
 if(options.detailError)assert.equal(result.movie.details.cast.length,0);
 }
});

test('poster search returns up to two unique images and skips small images or wrong years',async()=>{const result=await harness({manyPosters:true}).findMovieFromImages('Find',images);assert.equal(result.movie.posters.length,2);assert.equal(new Set(result.movie.posters.map(item=>item.url)).size,2);assert.ok(result.movie.posters.every(item=>item.url.includes('poster-')));});

const video=[{mimeType:'video/mp4',fileUri:'https://r2.example/video',durationSeconds:60}];
const sceneQuery='Korean organ transplant recipients superpowers movie';
const correctedMatch={matched:true,title:'Hi-Five',titleUz:null,titleRu:null,year:2025,confidence:'high',answer:'Hi-Five (2025)',sourceIndexes:[0],language:'uz',visualFit:'consistent',mediaType:'movie',evidence:[{momentIndex:0,sourceIndex:0,sourceQuote:'Organ recipients develop superpowers in a Korean film.',explanation:'The organ recipients and their powers match the observed scene.',distinctive:true}]};
test('a tentative actor-based guess uses scene discovery instead of repeating the guessed title in a localized query',async()=>{
 const h=harness({clueOverride:{titleIsGuess:true,sceneQuery},matchOverride:correctedMatch});
 const result=await h.findMovieFromImages('Find',video,undefined,undefined,'brief');
 assert.equal(result.movie.title,'Hi-Five');assert.equal(result.movie.identitySources[0].url,'https://example.com/hi-five');
 assert.equal(h.calls.length,2);assert.equal(h.searchQueries.length,1);assert.equal(h.searchQueries[0],sceneQuery);
});
test('a rejected actor-based title gets one scene search and can recover the correct film',async()=>{
 const h=harness({clueOverride:{sceneQuery:'people receiving organs gain strange powers film',moments:[{seconds:2,observation:'Korean organ transplant recipients superpowers',dialogue:null}]},matchOverride:{title:'He Is Psychometric',year:2019,mediaType:'series',visualFit:'conflicting'},recoveryMatch:correctedMatch});
 const result=await h.findMovieFromImages('Find',video,undefined,undefined,'brief');
 assert.equal(result.movie.title,'Hi-Five');assert.equal(result.movie.year,2025);
 assert.equal(result.movie.identitySources[0].url,'https://example.com/hi-five');
 assert.equal(h.searchQueries.filter(query=>query===sceneQuery+' film').length,1);assert.equal(h.calls.length,3);
});
test('an immediately clear video keeps its two-call fast path with one supported scene connection',async()=>{
 const h=harness({matchOverride:{visualFit:'consistent'}});
 assert.equal((await h.findMovieFromImages('Find',video,undefined,undefined,'brief')).movie.title,'Interstellar');
 assert.equal(h.calls.length,2);assert.equal(h.searchQueries.includes(sceneQuery),false);
});

test('a self-reinforcing actor/title guess cannot publish if independent frames are unavailable',async()=>{
 const h=harness({clueOverride:{actorHypotheses:[{name:'Actor Example',confidence:'high'}],sceneQuery:'Actor Example wormhole movie',searchAnchors:['space journey','wormhole']},
  matchOverride:{visualFit:'consistent'}});
 await assert.rejects(()=>h.findMovieFromImages('Find',video,undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
 assert.equal(h.searches(),2);assert.equal(h.posters(),0);
});
test('a failed scene recovery cannot publish an explicitly conflicting identification',async()=>{
 const h=harness({clueOverride:{sceneQuery:'people receiving organs gain strange powers film',moments:[{seconds:2,observation:'Korean organ transplant recipients superpowers',dialogue:null}]},matchOverride:{visualFit:'conflicting'},recoveryError:true});
 await assert.rejects(()=>h.findMovieFromImages('Find',video,undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
 assert.equal(h.posters(),0);
});

test('a confident actor guess still searches the scene and is not included as verification evidence',async()=>{
 const h=harness({clueOverride:{query:'Wrong old film 2022 Owen Wilson',titles:['Wrong old film'],titleIsGuess:false,
  sceneQuery:'Owen Wilson car chase movie'},matchOverride:{visualFit:'consistent'}});
 await h.findMovieFromImages('Find',video,undefined,undefined,'brief');
 assert.equal(h.searchQueries[0],'Owen Wilson car chase movie');assert.equal(h.searches(),1);
 const payload=JSON.parse(h.calls[1].contents[0].parts.at(-1).text);
 assert.equal(payload.initialTitleHypotheses,undefined);assert.equal(payload.clues,undefined);
});
test('an ungrounded confident video match never reaches poster/link enrichment',async()=>{
 const h=harness({matchOverride:{evidence:[],visualFit:'consistent'},
  recoveryMatch:{...correctedMatch,evidence:[]}});
 await assert.rejects(()=>h.findMovieFromImages('Find',video,undefined,undefined,'brief'),e=>e.failureCode==='identity_unconfirmed');
 assert.equal(h.searches(),2);assert.equal(h.posters(),0);
});
test('a video matched to the stored synopsis needs no Serper discovery call',async()=>{
 const details=completeDossier();details.synopsis.value='Astronauts travel through a wormhole to save humanity.';
 const cachedMovie={catalogId:8001,title:'Interstellar',titleUz:'Interstellar',year:2014,details,sources:[],posters:[]};
 const h=harness({cachedMovie,cacheOverride:{visualFit:'consistent',evidence:[{momentIndex:0,sourceIndex:0,
  sourceQuote:details.synopsis.value,explanation:'The wormhole journey to save humanity matches the clip.',distinctive:true}]}});
 const result=await h.findMovieFromImages('Find',video);
 assert.equal(result.movie,cachedMovie);assert.equal(h.searches(),0);assert.equal(h.calls.length,2);
});
test('a confident database actor resemblance cannot skip independent scene discovery',async()=>{
 const cachedMovie={catalogId:8001,title:'Interstellar',year:2014,details:completeDossier(),sources:[],posters:[]};
 const h=harness({cachedMovie,cacheOverride:{visualFit:'consistent',evidence:[]}});
 await h.findMovieFromImages('Find',video,undefined,undefined,'brief');
 assert.ok(h.searches()>0);assert.equal(h.searchQueries[0],'astronauts wormhole save humanity movie');
});

test('a film page found after recognition restores stored posters and year when the model omitted the year',async()=>{
 const stored={catalogId:8059,title:'Interstellar',titleUz:null,titleRu:null,year:2014,confidence:'high',details:completeDossier(),sources:[],posters:[{url:'https://stored.example/poster.jpg',sourceUrl:null}],uzbekLinks:[{title:'Interstellar',url:'https://uzmovi.net/123-interstellar.html',site:'uzmovi.net'}]};
 const h=harness({cachedLater:stored,matchOverride:{year:null}});
 const answer=await h.findMovieFromImages('Find',images,undefined,undefined,'brief');
 assert.equal(answer.movie.catalogId,8059);assert.equal(answer.movie.year,2014);
 assert.equal(answer.movie.posters[0].url,'https://stored.example/poster.jpg');
});

test('thin catalogue evidence is enriched before the first verdict within two discovery searches',async()=>{
 const h=harness({clueOverride:{query:'Interstellar 2014 astronauts wormhole scene'},searchResponses:[
  {organic:[{title:'Interstellar (2014)',link:'https://www.imdb.com/title/tt0816692/',snippet:'A science fiction film.'},...Array.from({length:5},(_,i)=>({title:'Unrelated '+i,link:'https://example.com/noise'+i,snippet:'Unrelated catalogue.'}))]},
  {organic:[{title:'Interstellar (2014)',link:'https://example.com/plot',snippet:'Astronauts travel through a wormhole to save humanity.'}]}
 ]});
 const result=await h.findMovieFromImages('Find',[{mimeType:'video/mp4',fileUri:'https://r2.example/short',durationSeconds:46}],undefined,undefined,'brief');
 assert.equal(h.searches(),2);assert.equal(h.calls.length,2);assert.equal(result.movie.title,'Interstellar');
});
