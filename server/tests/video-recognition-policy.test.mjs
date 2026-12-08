import {test} from 'node:test';
import assert from 'node:assert/strict';
import {namedVideoSearchHint,recognitionReviewFrameTimes,actorAnchoredVideoMatch,mergeVideoDiscoverySources,videoSourceLeadQuery,supportedReviewCandidates,indexedVideoMoments,videoSearchPlan,videoRecoveryQuery,hasVideoMatchEvidence} from '../dist/ai/utils/video-recognition-policy.js';

test('review frames include a short final reveal as well as the chosen observed action',()=>{
 const moments=[{seconds:2,observation:'Parents leave',dialogue:null},{seconds:33,observation:'The man looks below a table',dialogue:null}];
 const times=recognitionReviewFrameTimes(moments,35.884,1);
 assert.ok(times.includes(33));assert.ok(times.some(time=>time>35.5));assert.ok(times.includes(2));assert.ok(times.length<=4);
 for(const duration of [0.001,1,36,180])for(const index of [null,1,1.5,9]){
  const points=recognitionReviewFrameTimes(moments,duration,index);
  assert.ok(points.length>0&&points.length<=4);assert.ok(points.every(time=>time>=0&&time<duration));assert.equal(new Set(points).size,points.length);
 }
 for(const invalid of [0,-1,181,NaN,Infinity])assert.deepEqual(recognitionReviewFrameTimes(moments,invalid),[]);
});

test('a first title guess found through the same actor guess requires independent review',()=>{
 const clues={titles:['Example Movie'],actorHypotheses:[{name:'Actor Example',confidence:'high'}]};
 assert.equal(actorAnchoredVideoMatch(clues,'Actor Example prison movie','Example Movie'),true);
 assert.equal(actorAnchoredVideoMatch(clues,'a distinctive ring planted in a car movie','Example Movie'),false);
 assert.equal(actorAnchoredVideoMatch(clues,'Actor Example prison movie','Different Movie'),false);
 assert.equal(actorAnchoredVideoMatch({...clues,actorHypotheses:[{name:'Actor Example',confidence:'low'}]},'Actor Example movie','Example Movie'),false);
});

test('recovery retains referenced candidates even when they were last in the first search',()=>{
 const previous=Array.from({length:6},(_,i)=>({url:`old-${i}`}));
 const extra=Array.from({length:6},(_,i)=>({url:`new-${i}`}));
 const merged=mergeVideoDiscoverySources(previous,extra,[5,5,-1,90,0.5]);
 assert.equal(merged.length,10);assert.ok(merged.includes(previous[5]));
 assert.ok(extra.every(source=>merged.includes(source)));assert.equal(new Set(merged.map(x=>x.url)).size,10);
 assert.equal(mergeVideoDiscoverySources(previous,[previous[5],...extra],[5]).length,10);
});

test('title-less source leads must quote supplied text and reference a real observed moment',()=>{
 const moments=[{seconds:1,observation:'A man is arrested',dialogue:null}];
 const sources=[{title:'Actor Example plays a mechanic framed by a gangster and sent to prison',snippet:''}];
 const lead={sourceIndex:0,momentIndex:0,sourceQuote:sources[0].title};
 assert.equal(videoSourceLeadQuery(lead,moments,sources),sources[0].title+' film title');
 for(const patch of [{sourceIndex:5},{momentIndex:1},{sourceIndex:0.5},{sourceQuote:'Actor Example'},{sourceQuote:'Invented Actor is framed and sent to prison'}])
  assert.equal(videoSourceLeadQuery({...lead,...patch},moments,sources),undefined);
});

test('reconciliation considers only named sourced candidates with observed matches and no contradictions',()=>{
 const source=[{title:'The Example Film',snippet:'A crew escapes giant armoured warriors on a beach.'}];
 const candidate={title:'The Example Film',sourceIndexes:[0],observedMatch:'Crew escapes giants to boats',contradictions:[]};
 assert.deepEqual(supportedReviewCandidates([candidate],source),[candidate]);
 for(const patch of [{title:'Invented Film'},{sourceIndexes:[9]},{sourceIndexes:[0.5]},{sourceIndexes:[-1]},{observedMatch:''},{contradictions:['The soldiers and setting differ']}])
  assert.deepEqual(supportedReviewCandidates([{...candidate,...patch}],source),[]);
 assert.deepEqual(supportedReviewCandidates([{...candidate,title:'Example'}],[{title:'Counterexample',snippet:''}]),[]);
});

test('verification receives explicit moment indexes independent of scene timestamps',()=>{
 const input=[{seconds:0,observation:'Man in a forest',dialogue:null},{seconds:5,observation:'Woman embraces him',dialogue:null}];
 const indexed=indexedVideoMoments(input);
 assert.deepEqual(indexed.map(item=>[item.momentIndex,item.seconds]),[[0,0],[1,5]]);
 assert.equal('momentIndex' in input[0],false);
 const source=[{title:'Series',snippet:'The couple embraces in the forest.'}];
 const match={visualFit:'consistent',sourceIndexes:[0],evidence:[{momentIndex:5,sourceIndex:0,sourceQuote:source[0].snippet,explanation:'The scene matches.',distinctive:true}]};
 assert.equal(hasVideoMatchEvidence(match,input,source),false);
 assert.equal(hasVideoMatchEvidence({...match,evidence:[{...match.evidence[0],momentIndex:1}]},input,source),true);
});

test('a confident but wrong title cannot control video discovery',()=>{
 const plan=videoSearchPlan({query:'Wrong film 2022 actor car chase',titles:['Wrong film'],
  sceneQuery:'Actor passenger pursued in a car movie',moments:[{seconds:2,observation:'Passenger and driver escape a pursuing SUV',dialogue:null}]},40);
 assert.equal(plan.primary,'Actor passenger pursued in a car movie');
 assert.doesNotMatch(plan.primary,/Wrong film|2022/);
 assert.equal(plan.recovery,'Passenger and driver escape a pursuing SUV movie film');
});
test('invalid timestamps become untrusted search hints and never timed match evidence',()=>{
 const plan=videoSearchPlan({query:'Guess',titles:['Film (Part 2)'],sceneQuery:'Film (Part 2) car chase',moments:[
  {seconds:55,observation:'Not in this clip',dialogue:'Not in this clip either'}]},40);
 assert.equal(plan.primary,'car chase movie scene');assert.equal(plan.moments.length,0);
 assert.deepEqual(plan.untimedObservations,['Not in this clip']);
 assert.equal(plan.recovery,'Not in this clip movie film');
});
test('unknown title uses original dialogue and then later observed actions',()=>{
 const plan=videoSearchPlan({query:'',titles:[],moments:[{seconds:1,observation:'Door opens',dialogue:null},
  {seconds:8,observation:'Driver hides a medical container',dialogue:'We must get this to the hospital.'}]},20);
 assert.equal(plan.primary,'"We must get this to the hospital." movie film');
 assert.match(plan.recovery,/medical container/);
});

test('a short name-bearing original line can recover from an actor-contaminated first search',()=>{
 const plan=videoSearchPlan({query:'Wrong title',sceneQuery:'Wrong Actor cable car fight movie',searchAnchors:['cable car fight','walking on coals'],
  moments:[{seconds:16,observation:'A monk walks on coals',dialogue:'Strong mind can separate the body from its suffering.'},
   {seconds:57,observation:'A man aims a gun',dialogue:"It's all over, Ambrose."}]},60);
 assert.equal(plan.recovery,'"It\'s all over, Ambrose." movie film');
 assert.doesNotMatch(plan.recovery,/Wrong Actor/);
 const longVoiceover='The narrator describes a character called Someone and continues explaining events in a very long voiceover passage.';
 const generic=videoSearchPlan({query:'',sceneQuery:'a car chase movie',searchAnchors:['medical delivery','car chase'],moments:[{seconds:1,observation:'A car',dialogue:longVoiceover}]},40);
 assert.doesNotMatch(generic.recovery,/Someone/);
});
test('actor hypotheses aid discovery without carrying over an old film title',()=>{
 const plan=videoSearchPlan({query:'Wrong movie 2022',titles:['Wrong movie'],sceneQuery:'two couriers pursued in a car movie',
  actorHypotheses:[{name:'Actor One',confidence:'high'},{name:'Uncertain Actor',confidence:'low'}]},30);
 assert.equal(plan.primary,'Actor One two couriers pursued in a car movie');
 assert.doesNotMatch(plan.primary,/Wrong movie|Uncertain Actor/);
});
test('removing a guessed title does not corrupt a longer observation word',()=>{
 const plan=videoSearchPlan({query:'Drive',titles:['Drive'],sceneQuery:'driver and passenger fleeing in car'},30);
 assert.equal(plan.primary,'driver and passenger fleeing in car movie scene');
});

test('specific visible mechanisms survive broad scene summaries with at most two query choices',()=>{
 const plan=videoSearchPlan({query:'Wrong title',titles:['Wrong title'],sceneQuery:'futuristic soldiers hunting a man',
  searchAnchors:['eye transplant','robotic spiders','ice water bathtub'],recoveryQuery:'iris scan robot spiders movie',
  moments:[{seconds:1,observation:'A man undergoing eye surgery',dialogue:null},{seconds:113,observation:'The man hides under ice water in a bathtub',dialogue:null}]},100.132);
 assert.equal(plan.primary,'futuristic soldiers hunting a man movie scene');
 assert.equal(plan.recovery,'eye transplant robotic spiders movie scene');
 assert.equal(plan.moments.length,1);assert.equal(plan.moments[0].seconds,1);
 assert.deepEqual(plan.untimedObservations,['The man hides under ice water in a bathtub']);
 assert.equal(hasVideoMatchEvidence({visualFit:'consistent',sourceIndexes:[0],evidence:[{momentIndex:1,sourceIndex:0,
  sourceQuote:'The man hides in a bathtub',explanation:'A potential scene',distinctive:true}]},plan.moments,[{title:'Candidate',snippet:'The man hides in a bathtub'}]),false);
});

test('a grounded relational action leads discovery before isolated object labels',()=>{
 const clues={query:'',sceneQuery:'floating high heels horror movie',searchAnchors:['high heels floating above floor','woman upside down under table'],
 recoveryQuery:'woman hanging upside down beneath kitchen table smiling at man horror movie',recoveryMomentIndex:1,
 moments:[{seconds:2,observation:'Black heels hover above floor',dialogue:null},
 {seconds:20,observation:'A woman hanging upside down beneath the kitchen table is smiling at a man',dialogue:null}]};
 const plan=videoSearchPlan(clues,36);
 assert.equal(plan.primary,clues.recoveryQuery);
 assert.equal(plan.recovery,clues.sceneQuery);
 for(const patch of [{recoveryMomentIndex:9},{recoveryMomentIndex:0.5},{moments:[clues.moments[0],{...clues.moments[1],seconds:80}]},
  {recoveryQuery:'a completely unrelated imaginary story movie'}]){
  const fallback=videoSearchPlan({...clues,...patch},36);
  assert.equal(fallback.primary,clues.sceneQuery);
  assert.match(fallback.recovery,/high heels floating above floor woman upside down/);
 }
});
test('recovery researches a web-discovered candidate rather than quoting generic dubbed dialogue',()=>{
 const match={title:'New Film',year:2026,sourceIndexes:[0]};
 const sources=[{title:'Actor talks about New Film',snippet:'Two couriers are chased during a medical delivery.'}];
 assert.equal(videoRecoveryQuery(match,sources,[{name:'Actor One',confidence:'high'}],'"Why are you asking?" movie'),
  '"New Film" 2026 Actor One movie plot synopsis');
 assert.equal(videoRecoveryQuery({...match,title:'Invented Film'},sources,[],'actual scene movie'),'actual scene movie');
 assert.equal(videoRecoveryQuery({...match,sourceIndexes:[9]},sources,[],'actual scene movie'),'actual scene movie');
});
test('a mistaken actor does not contaminate the independent semantic recovery query',()=>{
 const plan=videoSearchPlan({query:'Wrong title',titles:['Wrong title'],sceneQuery:'Actor car chase',
 recoveryQuery:'movie courier valuable medical delivery pursued by cartel',
 actorHypotheses:[{name:'Wrong Actor',confidence:'high'}],
 moments:[{seconds:1,observation:'Two men driving',dialogue:'Why are you asking me that?'}]},30);
 assert.equal(plan.recovery,'movie courier valuable medical delivery pursued by cartel');
 assert.doesNotMatch(plan.recovery,/Wrong Actor|Why are you/);
});
const moments=[{seconds:2,observation:'Driver and courier flee a cartel with a medical delivery',dialogue:null}];
const sources=[{title:'Verified film',snippet:'A former soldier and his unlikely partner deliver medical cargo while pursued by a cartel.'}];
const supported={visualFit:'consistent',sourceIndexes:[0],evidence:[{momentIndex:0,sourceIndex:0,
 sourceQuote:'deliver medical cargo while pursued by a cartel',explanation:'The medical cargo, pair of couriers and pursuit match the observed action.',distinctive:true}]};
test('one actual scene/source connection is sufficient without adding a search',()=>{
 assert.equal(hasVideoMatchEvidence(supported,moments,sources),true);
});

test('a scene-descriptive source heading is evidence even with no snippet',()=>{
 const title='He delivers medical cargo while pursued by a cartel in The Example Film';
 const match={...supported,title:'The Example Film',evidence:[{...supported.evidence[0],sourceQuote:title}]};
 assert.equal(hasVideoMatchEvidence(match,moments,[{title,snippet:''}]),true);
 for(const quote of ['The Example Film','Actor Example','Invented scene description not in source']){
  assert.equal(hasVideoMatchEvidence({...match,evidence:[{...match.evidence[0],sourceQuote:quote}]},moments,[{title,snippet:''}]),false);
 }
 assert.equal(hasVideoMatchEvidence({...match,evidence:[{...match.evidence[0],distinctive:false}]},moments,[{title,snippet:''}]),false);
});
test('actor-only resemblance, invented quotes and invalid references cannot authorize publication',()=>{
 for(const change of [{distinctive:false},{sourceQuote:'Invented exact plot about this clip'},
  {momentIndex:9},{sourceIndex:9},{explanation:''}]){
  assert.equal(hasVideoMatchEvidence({...supported,evidence:[{...supported.evidence[0],...change}]},moments,sources),false);
 }
 assert.equal(hasVideoMatchEvidence({...supported,evidence:[]},moments,sources),false);
 assert.equal(hasVideoMatchEvidence({...supported,visualFit:'uncertain'},moments,sources),false);
 assert.equal(hasVideoMatchEvidence({...supported,sourceIndexes:[1]},moments,sources),false);
});

test('a named hypothesis is searched only when its query also preserves literal observed scene details',()=>{
 const clues={query:'Example Film 2020 bathroom shampoo scene',titles:['Example Film'],moments:[{seconds:3,observation:'A child with shampoo in a bathroom',dialogue:null}],actorHypotheses:[]};
 assert.equal(namedVideoSearchHint(clues),clues.query);
 assert.equal(namedVideoSearchHint({...clues,query:'Example Film 2020 movie'}),undefined);
 assert.equal(namedVideoSearchHint({...clues,query:'Example Film Actor Name',actorHypotheses:[{name:'Actor Name'}]}),undefined);
 assert.equal(namedVideoSearchHint({...clues,titles:['Another Film']}),undefined);
});
