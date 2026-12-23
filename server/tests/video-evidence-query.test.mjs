import {test} from 'node:test';
import assert from 'node:assert/strict';
import {videoEvidenceQuery} from '../dist/ai/utils/video-evidence-query.js';
const clues={query:'Winter Adventure 2017 toy workshop masks scene',titles:['Winter Adventure'],year:2017,searchAnchors:['toy workshop masks'],moments:[{seconds:1,observation:'Workers in a toy workshop hold masks',dialogue:null}]};
const thin=[{title:'Winter Adventure (2017)',snippet:'Comedy. Starring Actor. Watch clips.'}];
test('thin grounded title results use a short plot query, without an extra actor/scene restriction',()=>{
 assert.equal(videoEvidenceQuery(clues,thin),'Winter Adventure 2017 synopsis');
});
test('rich scene evidence needs no additional search',()=>{
 assert.equal(videoEvidenceQuery(clues,[{...thin[0],snippet:'Workers in a toy workshop hold masks.'}]),undefined);
});
test('unrelated or conflicting-year sources do not reinforce a guessed title',()=>{
 assert.equal(videoEvidenceQuery(clues,[{title:'Another movie',snippet:'Comedy'}]),undefined);
 assert.equal(videoEvidenceQuery(clues,[{...thin[0],title:'Winter Adventure (2001)'}]),undefined);
});
test('an ungrounded title alone cannot trigger plot prefetch',()=>{
 assert.equal(videoEvidenceQuery({...clues,query:'Winter Adventure 2017 movie'},thin),undefined);
});
test('empty evidence retains the normal discovery flow',()=>{
 assert.equal(videoEvidenceQuery(clues,[]),undefined);
});

test('mixed unrelated results do not block enrichment of a thin named candidate',()=>{
 const noise=Array.from({length:5},(_,index)=>({title:'Unrelated result '+index,snippet:'A lengthy unrelated page: '+ 'toy workshop masks unrelated '.repeat(16)}));
 assert.equal(videoEvidenceQuery(clues,[...thin,...noise]),'Winter Adventure 2017 synopsis');
});
test('a list entry can support retrieval but not identification',()=>{
 assert.equal(videoEvidenceQuery(clues,[{title:'Movies A-Z',snippet:'Winter Adventure (2017). Another film (2001).'}, {title:'Other (2020)',snippet:'A different movie.'}]),'Winter Adventure 2017 synopsis');
});
