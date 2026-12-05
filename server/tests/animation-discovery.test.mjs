import {test} from 'node:test';
import assert from 'node:assert/strict';
import {animationFrameTimes,animationCandidateQuery,neutralAnimationQuery} from '../dist/ai/utils/animation-discovery.js';
import {reviewFrameTimes} from '../dist/ai/services/video-review-frames.service.js';

test('a character observation takes priority over regularly spaced scenery frames',()=>{
 const times=animationFrameTimes([{seconds:0,observation:'A wooden door opens'},{seconds:5,observation:'A man wrapped in a blanket shivers'},
  {seconds:7,observation:'Bare feet on planks'},{seconds:44,observation:'A face outside this clip'}],14.115);
 assert.equal(times[0],5);assert.equal(times[1],5.35);assert.ok(times.length<=4);
 assert.deepEqual(reviewFrameTimes(14.115,times),times);assert.ok(!times.includes(44));
 assert.deepEqual(reviewFrameTimes(14.115,[-1,200,NaN]),reviewFrameTimes(14.115));
});

test('a short excerpt never determines the runtime format of its source work',()=>{
 assert.equal(neutralAnimationQuery('animated short film winter scene'),'animated film winter scene');
 assert.equal(neutralAnimationQuery('short animation man in snow'),'animation man in snow');
 assert.equal(neutralAnimationQuery('animated film series character'),'animated film series character');
});

test('character hypotheses produce bounded discovery hints, not unsupported movie results',()=>{
 const description={visualStyle:'Drawn animation',characterDescriptions:['A distinctive face'],
  hypotheses:[{title:'Example Film',character:'Example Character',confidence:'high',visibleSupport:'Distinctive hair and face with clothing match.'}],characterQuery:'man winter animation'};
 assert.match(animationCandidateQuery(description),/^"Example Film" Example Character animated film character$/);
 assert.equal(animationCandidateQuery({...description,hypotheses:[{...description.hypotheses[0],confidence:'low'}]}),'man winter animation');
 assert.equal(animationCandidateQuery({...description,hypotheses:[{...description.hypotheses[0],visibleSupport:''}]}),'man winter animation');
});
