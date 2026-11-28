import test from 'node:test';
import assert from 'node:assert/strict';
import { clearConversationHistory } from '../dist/ai/services/conversation-history.service.js';

test('clear-all marks only owned idle chats and durably schedules existing R2 cleanup before waking it', async () => {
  const order=[];
  const result=await clearConversationHistory('owner', {
    conversations: { updateMany: async (filter, update) => {
      assert.equal(filter.userId,'owner'); assert.equal(filter.deletedAt,null); assert.ok(filter.lockUntil.$lte instanceof Date);
      assert.equal(update.$set.cleanupPending,true); assert.ok(update.$set.deletedAt instanceof Date);
      assert.equal(update.$set.title,''); assert.equal(+update.$set.cleanupNextAttemptAt,0);
      assert.equal(update.$set.activeRequestId,''); order.push('persisted');
    } },
    wake:()=>order.push('wake'), list:async owner=>{assert.equal(owner,'owner');order.push('list');return [];},
  });
  assert.deepEqual(order,['persisted','wake','list']); assert.deepEqual(result,{conversations:[],cleanupPending:true});
});
test('a busy chat remains visible for retry instead of losing live media references', async () => {
  const busy={id:'busy',title:'Still processing',pinned:true};
  const result=await clearConversationHistory('owner',{conversations:{updateMany:async()=>({})},wake(){},list:async()=>[busy]});
  assert.deepEqual(result.conversations,[busy]);
});
test('database failure does not report a successful clear or start destructive cleanup', async () => {
  let woke=false;
  await assert.rejects(clearConversationHistory('owner',{conversations:{updateMany:async()=>{throw Error('db unavailable');}},wake(){woke=true;},list:async()=>[]}),/db unavailable/);
  assert.equal(woke,false);
});
