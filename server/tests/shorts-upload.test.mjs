import test from 'node:test';
import assert from 'node:assert/strict';
import { reserveShortUpload, finishShortUpload, cleanShortUploads, createShortUploadSigner } from '../dist/shorts/admin/shorts-upload.service.js';
import { S3Client } from '@aws-sdk/client-s3';
import { Short, ShortsJob } from '../dist/shorts/shorts.model.js';
import { Movie } from '../dist/models/Movie.js';
const data = { title: ' Manual clip ', description: 'About', movieId: 42, size: 1024, type: 'video/mp4' };
function media(overrides = {}) { return { sign: async () => 'https://r2.example/signed-put', head: async () => ({ ContentLength: 1024, ContentType: 'video/mp4' }), remove: async () => ({}), ...overrides }; }

test('signed direct PUT has no empty-body checksum and binds content length', async () => {
  const client = new S3Client({ region: 'auto', endpoint: 'https://example.r2.cloudflarestorage.com', credentials: { accessKeyId: 'fake', secretAccessKey: 'fake' } });
  const sign = createShortUploadSigner(client);
  const url = new URL(await sign('shorts-upload/test/source.mp4', 'video/mp4', 1024, 'test'));
  assert.equal(url.searchParams.has('x-amz-checksum-crc32'), false);
  assert.match(url.searchParams.get('X-Amz-SignedHeaders'), /content-length/);
});

test('manual reservation requires an existing movie and bounded metadata; storage key is server generated', async () => {
  const original = { exists: Movie.exists, create: ShortsJob.create }; let row, calls = 0;
  Movie.exists = async () => true; ShortsJob.create = async input => { row = input; };
  try {
    const result = await reserveShortUpload(data, media({ sign: async (key, type, size) => {
      calls++; assert.match(key, /^shorts\/[a-f0-9]{64}\/video\.mp4$/); assert.equal(type, data.type); assert.equal(size, 1024); return 'signed';
    } }));
    assert.equal(result.id, row._id); assert.equal(row.status, 'uploading'); assert.equal(row.manualMovieId, 42);
    assert.equal(row.presentation.title, 'Manual clip'); assert.equal(row.source.kind, 'r2');
    assert.equal(row.manualDirect, true);
    for (const input of [{ ...data, size: 81 * 1024 * 1024 }, { ...data, type: 'image/jpeg' }, { ...data, source: { key: 'chatvideo/private' } }])
      await assert.rejects(reserveShortUpload(input, media()), error => error.status === 400);
    Movie.exists = async () => null;
    await assert.rejects(reserveShortUpload(data, media()), error => error.status === 400);
    assert.equal(calls, 1);
  } finally { Movie.exists = original.exists; ShortsJob.create = original.create; }
});

test('finalization checks actual R2 metadata and repeated completion never requeues a finished job', async () => {
  const original = { find: ShortsJob.findOne, update: ShortsJob.updateOne };
  const row = { _id: 'a'.repeat(64), status: 'uploading', uploadSize: 1024, uploadType: 'video/mp4', uploadExpiresAt: new Date(Date.now() + 60000), source: { key: 'own-stage' } };
  let writes = 0, heads = 0, wakes = 0;
  ShortsJob.findOne = filter => { assert.equal(filter.manual, true); return { select() { return this; }, lean: async () => row }; };
  ShortsJob.updateOne = async (filter, update) => { assert.equal(filter.status, 'uploading'); writes++; Object.assign(row, update.$set); return { matchedCount: 1 }; };
  try {
    await assert.rejects(finishShortUpload(row._id, media({ head: async () => ({ ContentLength: 10, ContentType: 'video/mp4' }) }), async () => {}), error => error.status === 400);
    assert.equal(writes, 0);
    const storage = media({ head: async () => { heads++; return { ContentLength: 1024, ContentType: 'video/mp4' }; } });
    assert.equal((await finishShortUpload(row._id, storage, async () => { wakes++; })).status, 'pending');
    row.status = 'completed'; row.shortId = 'b'.repeat(24);
    assert.equal((await finishShortUpload(row._id, storage, async () => { wakes++; })).shortId, row.shortId);
    assert.equal(writes, 1); assert.equal(heads, 1); assert.equal(wakes, 1);
  } finally { ShortsJob.findOne = original.find; ShortsJob.updateOne = original.update; }
});

test('staging cleanup retains failed deletes for retry and never removes chat or published Shorts files', async () => {
  const original = { find: ShortsJob.find, update: ShortsJob.updateOne, many: ShortsJob.updateMany };
  const id = 'a'.repeat(64), key = `shorts-upload/${id}/source.mp4`, removed = [], completed = [];
  ShortsJob.updateMany = async filter => { assert.equal(filter.$or[0].status, 'uploading'); assert.ok(filter.uploadExpiresAt.$lte); };
  ShortsJob.find = filter => {
    assert.deepEqual(filter.status.$in, ['completed', 'duplicate', 'failed']); assert.equal(filter.uploadCleaned, false);
    return { sort() { return this; }, limit() { return this; }, lean: async () => [{ _id: id, source: { kind: 'r2', key } }, { _id: id, source: { kind: 'r2', key: 'chatvideo/private' } }, { _id: id, source: { kind: 'r2', key: `shorts/${id}/video.mp4` } }] };
  };
  ShortsJob.updateOne = async (filter, update) => { if (update.$set.uploadCleaned) completed.push(filter._id); else assert.ok(update.$set.uploadCleanupNextAt > new Date()); };
  try {
    await cleanShortUploads(media({ remove: async target => { removed.push(target); throw Error('offline'); } }));
    assert.equal(completed.length, 0);
    await cleanShortUploads(media({ remove: async target => { removed.push(target); return {}; } }));
    assert.deepEqual(removed, [key, key]); assert.deepEqual(completed, [id]);
  } finally { ShortsJob.find = original.find; ShortsJob.updateOne = original.update; ShortsJob.updateMany = original.many; }
});

test('manual direct completion publishes immediately without AI queue, frame hashes or duplicate matching', async () => {
  const original = { find: ShortsJob.findOne, update: ShortsJob.updateOne, short: Short.updateOne, movie: Movie.findOne };
  const rows = new Map(['a', 'b'].map(letter => { const id=letter.repeat(64); return [id, { _id:id, manualDirect:true, status:'uploading', uploadExpiresAt:new Date(Date.now()+60000), uploadSize:1024,
    source:{ key:`shorts/${id}/video.mp4` }, manualMovieId:42, manualDuration:12, presentation:{title:'Same video',description:''} }]; }));
  const writes=[]; let wakes=0;
  ShortsJob.findOne=filter=>({select(){return this;},lean:async()=>rows.get(filter._id)});
  ShortsJob.updateOne=async(filter,update)=>{Object.assign(rows.get(filter._id),update.$set);return {matchedCount:1};};
  Short.updateOne=async(filter,update)=>{writes.push({filter,row:update.$setOnInsert});return {};};
  Movie.findOne=()=>({select(){return this;},lean:async()=>({homeImgPoster:'/img/movie.jpg'})});
  try {
    for(const id of rows.keys()) {
      assert.equal((await finishShortUpload(id,media(),async()=>{wakes++;})).status,'completed');
      assert.equal((await finishShortUpload(id,media(),async()=>{wakes++;})).status,'completed');
    }
    assert.equal(wakes,0);assert.equal(writes.length,2);
    assert.notEqual(writes[0].row.fileHash,writes[1].row.fileHash);
    for(const write of writes) {assert.equal(write.row.status,'ready');assert.equal(write.row.fingerprintVersion,0);assert.deepEqual(write.row.frames,[]);assert.equal(write.row.thumbnailKey,'');assert.equal(write.row.manual,true);}
  } finally {ShortsJob.findOne=original.find;ShortsJob.updateOne=original.update;Short.updateOne=original.short;Movie.findOne=original.movie;}
});

test('abandoned direct uploads are cleaned but published manual videos are preserved', async () => {
  const original={find:ShortsJob.find,many:ShortsJob.updateMany,update:ShortsJob.updateOne,exists:Short.exists};
  const removed=[],id='a'.repeat(64),other='b'.repeat(64);
  ShortsJob.updateMany=async()=>({});ShortsJob.updateOne=async()=>({});
  ShortsJob.find=()=>({sort(){return this;},limit(){return this;},lean:async()=>[id,other].map(value=>({_id:value,manualDirect:true,source:{kind:'r2',key:`shorts/${value}/video.mp4`}}))});
  Short.exists=async filter=>filter.videoKey.includes(other)?{_id:'published'}:null;
  try {await cleanShortUploads(media({remove:async key=>{removed.push(key);return {};}}));assert.deepEqual(removed,[`shorts/${id}/video.mp4`]);}
  finally {ShortsJob.find=original.find;ShortsJob.updateMany=original.many;ShortsJob.updateOne=original.update;Short.exists=original.exists;}
});
