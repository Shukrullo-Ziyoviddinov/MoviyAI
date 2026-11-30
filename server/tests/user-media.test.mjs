import test from 'node:test';
import assert from 'node:assert/strict';
import { clearUserMedia, cleanupUserMedia } from '../dist/ai/user-media/user-media.service.js';
import { chatImageKey, chatVideoKey } from '../dist/services/r2.service.js';
import { Conversation, ChatTurn } from '../dist/ai/models/conversation.model.js';
import { reserveImages } from '../dist/ai/services/direct-image.service.js';
import { reserveVideo } from '../dist/ai/services/direct-video.service.js';
import { createShortsSourceRetention } from '../dist/shorts/shorts-source-retention.js';
import { createShortsSourceDeletion } from '../dist/shorts/shorts-source-deletion.js';

const imageHash = 'a'.repeat(64), videoHash = 'b'.repeat(64);
function harness() {
  const row = { _id: 'turn', userId: 'owner', conversationId: 'chat', requestId: 'request', status: 'completed',
    mediaDeletedAt: new Date(), mediaCleanupPending: true, text: 'Find this film', answer: 'The movie answer',
    movie: { posters: [{ url: 'https://ai.test/poster' }] }, characterImages: [{ url: 'https://ai.test/actor' }],
    recommendations: [{ movie: { title: 'A recommendation' } }],
    images: [{ hash: imageHash, key: chatImageKey('chat', 'request', 0, imageHash) }],
    videos: [{ hash: videoHash, key: chatVideoKey('chat', 'request', videoHash) }], checkpoints: { privateMedia: 'old url' },
  };
  const calls = []; let fail = false, locked = true;
  const deps = {
    conversations: {
      async findOneAndUpdate(filter) { assert.equal(filter.userId, 'owner'); assert.equal(filter._id, 'chat'); assert.equal(filter.deletedAt, null); assert.ok(filter.lockUntil.$lte instanceof Date); return locked ? {} : null; },
      async updateOne(filter) { assert.equal(filter.userId, 'owner'); assert.ok(filter.lockToken); calls.push('unlock'); },
    },
    turns: {
      findOne(filter) { assert.equal(filter.userId, 'owner'); return { lean: async () => structuredClone(row) }; },
      async updateOne(filter, update) { assert.equal(filter.userId, 'owner'); Object.assign(row, update.$set); calls.push('db'); },
    },
    images: { find(filter) { assert.deepEqual(filter, { userId: 'owner', conversationId: 'chat', requestId: 'request' }); return { lean: async () => [{ images: [{ hash: imageHash, key: chatImageKey('chat', 'request', 0, imageHash) }] }] }; } },
    videos: { find() { return { lean: async () => [{ hash: videoHash, key: chatVideoKey('chat', 'request', videoHash) }] }; } },
    async remove(key) { calls.push(key); if (fail) throw Error('storage offline'); },
  };
  return { row, deps, calls, fail(value) { fail = value; }, lock(value) { locked = value; } };
}
test('only user upload fields are cleared; conversation text, AI posters, portraits and recommendations remain', async () => {
  const h = harness(), before = structuredClone(h.row);
  await cleanupUserMedia(h.row, h.deps);
  assert.deepEqual(h.row.images, []); assert.deepEqual(h.row.videos, []); assert.deepEqual(h.row.checkpoints, {});
  assert.equal(h.row.mediaCleanupPending, false);
  for (const field of ['text', 'answer', 'movie', 'characterImages', 'recommendations']) assert.deepEqual(h.row[field], before[field]);
  assert.deepEqual(h.calls.slice(0, 2), [before.images[0].key, before.videos[0].key]);
  assert.equal(h.calls[2], 'db'); assert.equal(h.calls.at(-1), 'unlock');
});

test('a Shorts namespace can never be deleted as a chat attachment', async () => {
  const h=harness(); h.row.videos[0].key=`shorts/${videoHash}/video.mp4`;
  await cleanupUserMedia(h.row,h.deps);
  assert.equal(h.calls.some(value=>value.startsWith('shorts/')),false);
  assert.equal(h.row.mediaCleanupPending,true);
  assert.equal(h.row.answer,'The movie answer');
});

test('settings media cleanup clears UI references immediately; durable cleanup deletes the held video after Shorts completion', async () => {
  const h=harness(), videoKey=h.row.videos[0].key, deletions=new Map(); let completed=false;
  const now=new Date();
  const retention=createShortsSourceRetention({jobs:async()=>completed?[]:[{_id:'short-job',status:'pending',createdAt:now}],
    expire:async()=>false,defer:async key=>{deletions.set(key,{_id:key});},now:()=>now});
  const remove=h.deps.remove;
  h.deps.remove=async key=>{if(key===videoKey&&await retention.deferDeletion(key))return;await remove(key);};
  await cleanupUserMedia(h.row,h.deps);
  assert.deepEqual(h.row.videos,[]);assert.equal(h.row.mediaCleanupPending,false);assert.equal(h.row.answer,'The movie answer');
  assert.ok(deletions.has(videoKey));assert.equal(h.calls.includes(videoKey),false);
  completed=true;
  const drain=createShortsSourceDeletion({rows:async()=>[...deletions.values()],held:retention.held,
    remove,complete:async key=>{deletions.delete(key);},retry:async()=>{},now:()=>now});
  await drain(videoKey);
  assert.ok(h.calls.includes(videoKey));assert.equal(deletions.size,0);
  assert.equal(h.calls.some(key=>key.startsWith('shorts/')),false);
});
test('R2 failure retains keys and pending cleanup, backs off, and retry completes without losing answers', async () => {
  const h = harness(); h.fail(true); await cleanupUserMedia(h.row, h.deps);
  assert.equal(h.row.images.length, 1); assert.equal(h.row.videos.length, 1); assert.equal(h.row.mediaCleanupPending, true);
  assert.equal(h.row.mediaCleanupAttempts, 1); assert.ok(h.row.mediaCleanupNextAttemptAt > new Date());
  h.fail(false); await cleanupUserMedia(h.row, h.deps);
  assert.equal(h.row.mediaCleanupPending, false); assert.equal(h.row.answer, 'The movie answer');
});
test('active chat lock defers cleanup and yields its batch slot without touching R2', async () => {
  const h = harness(); h.lock(false); await cleanupUserMedia(h.row, h.deps);
  assert.equal(h.row.images.length, 1); assert.ok(h.row.mediaCleanupNextAttemptAt > new Date());
  assert.deepEqual(h.calls, ['db']);
});
test('foreign or corrupt media keys are not deleted and their cleanup remains retryable', async () => {
  const h = harness(); h.row.images[0].key = 'movieimg/another-user-poster.jpg';
  await cleanupUserMedia(h.row, h.deps);
  assert.equal(h.row.mediaCleanupPending, true); assert.ok(!h.calls.some(item => item.includes('movieimg')));
  assert.equal(h.row.images[0].key, 'movieimg/another-user-poster.jpg');
});
test('clear request is owner scoped and marks only saved attachment turns, without deleting messages', async () => {
  const steps = [];
  const result = await clearUserMedia('owner', { turns: {
    async updateMany(filter, update) {
      assert.equal(filter.userId, 'owner'); assert.ok(!('$unset' in update));
      if (filter.mediaDeletedAt === null) {
        assert.deepEqual(filter.status.$in, ['completed', 'failed', 'stopped', 'processing']);
        assert.deepEqual(filter.$or, [{ 'images.0': { $exists: true } }, { 'videos.0': { $exists: true } }]);
        assert.equal(update.$set.mediaCleanupPending, true); assert.ok(update.$set.mediaDeletedAt instanceof Date);
        steps.push('persist'); return { modifiedCount: 3 };
      }
      assert.equal(filter.status, 'failed'); assert.equal(update.$set.status, 'stopped'); steps.push('unblock');
    },
    async countDocuments(filter) { assert.equal(filter.userId, 'owner'); return 0; },
  }, wake() { steps.push('wake'); } });
  assert.deepEqual(result, { clearedCount: 3, remaining: 0, pending: true }); assert.deepEqual(steps, ['persist', 'unblock', 'wake']);
});
test('deleted media cannot acquire new signed PUT URLs through image or video reservations', async () => {
  const exists=Conversation.exists, find=ChatTurn.findOne;
  Conversation.exists=async()=>true;
  ChatTurn.findOne=()=>({lean:async()=>({mediaDeletedAt:new Date()})});
  try {
    await assert.rejects(reserveImages('owner','chat','request',[{hash:imageHash,size:100,mimeType:'image/jpeg'}]),/USER_MEDIA_DELETED/);
    await assert.rejects(reserveVideo('owner','chat','request',{hash:videoHash,size:100,mimeType:'video/mp4'}),/USER_MEDIA_DELETED/);
  } finally { Conversation.exists=exists; ChatTurn.findOne=find; }
});
test('a processing turn left after an expired conversation lease is stopped and cleaned instead of remaining stuck', async () => {
  const h=harness(); h.row.status='processing';
  await cleanupUserMedia(h.row,h.deps);
  assert.equal(h.row.status,'stopped'); assert.equal(h.row.mediaCleanupPending,false);
  assert.deepEqual(h.row.images,[]); assert.equal(h.row.answer,'The movie answer');
});
test('partial R2 deletion is retryable: references survive until both image and video are gone', async () => {
  const h=harness(); const image=h.row.images[0].key, video=h.row.videos[0].key;
  const objects=new Set([image,video]); let videoFailure=true;
  h.deps.remove=async key=>{ if(key===video&&videoFailure)throw Error('temporary video deletion failure'); objects.delete(key); };
  await cleanupUserMedia(h.row,h.deps);
  assert.equal(objects.has(image),false); assert.equal(objects.has(video),true);
  assert.equal(h.row.images.length,1); assert.equal(h.row.videos.length,1); assert.equal(h.row.mediaCleanupPending,true);
  videoFailure=false; await cleanupUserMedia(h.row,h.deps);
  assert.equal(objects.size,0); assert.deepEqual(h.row.images,[]); assert.deepEqual(h.row.videos,[]);
  assert.equal(h.row.mediaCleanupPending,false); assert.equal(h.row.answer,'The movie answer');
});
test('DB failure after successful R2 deletion retains a resumable cleanup and never removes AI content', async () => {
  const h=harness(), update=h.deps.turns.updateOne; let failOnce=true;
  const objects=new Set([h.row.images[0].key,h.row.videos[0].key]);
  h.deps.remove=async key=>{objects.delete(key);};
  h.deps.turns.updateOne=async (filter,patch)=>{
    if(patch.$set.mediaCleanupPending===false&&failOnce){failOnce=false;throw Error('DB write temporarily failed');}
    return update(filter,patch);
  };
  await cleanupUserMedia(h.row,h.deps);
  assert.equal(objects.size,0); assert.equal(h.row.mediaCleanupPending,true); assert.equal(h.row.images.length,1);
  await cleanupUserMedia(h.row,h.deps);
  assert.equal(h.row.mediaCleanupPending,false); assert.deepEqual(h.row.images,[]);
  assert.equal(h.row.movie.posters[0].url,'https://ai.test/poster');
  assert.equal(h.row.characterImages[0].url,'https://ai.test/actor');
});
