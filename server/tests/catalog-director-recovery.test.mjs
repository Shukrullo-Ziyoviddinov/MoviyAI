import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverDirectorJobs } from '../dist/ai/catalog/repositories/catalog-director-recovery.js';
test('director recovery only requeues unresolved director-only jobs once, retaining identity and checkpoints',async()=>{
 let query,update,budget;const now=new Date('2026-12-01T12:00:00Z');
 const result=await recoverDirectorJobs(now,{updateMany(filter,patch){query=filter;update=patch;return{maxTimeMS(value){budget=value;return Promise.resolve({modifiedCount:2});}};}});
 assert.equal(result.modifiedCount,2);assert.equal(budget,5000);
 assert.deepEqual(query.status.$in,['failed','needs-enrichment','retry']);assert.equal(query.directorRecoveryVersion.$ne,1);assert.equal(query['issues.0'].$exists,true);
 assert.deepEqual(query.issues.$not.$elemMatch.path.$nin,['research.details.directors','description.uz.director','description.ru.director']);
 assert.equal(update.$set.status,'pending');assert.equal(update.$set.attempts,0);assert.equal(update.$set.directorRecoveryVersion,1);assert.equal(update.$set.nextAttemptAt,now);
 assert.equal(update.$unset,undefined);assert.equal(Object.hasOwn(update.$set,'draft'),false);assert.equal(Object.hasOwn(update.$set,'movieId'),false);
});
