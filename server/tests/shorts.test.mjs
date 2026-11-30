import test from 'node:test';
import assert from 'node:assert/strict';
import { frameHash, hashDistance, sameShort } from '../dist/shorts/shorts-fingerprint.js';
import { publishUniqueShort } from '../dist/shorts/shorts-publisher.js';
import { shortsSource } from '../dist/shorts/shorts-source.js';
import { Short } from '../dist/shorts/shorts.model.js';
const frames = ['000000000000ffff', '00000000ffff0000', '0000ffff00000000', 'ffff000000000000'].map((hash, i) => ({ time: i * 2, hash }));

test('difference hashes are bounded, deterministic and ignore uninformative frames', () => {
  assert.equal(frameHash(new Uint8Array(72)), null);
  const pixels = Uint8Array.from({ length: 72 }, (_, i) => i % 9 * 28);
  assert.equal(frameHash(pixels), '0000000000000000');
  assert.equal(hashDistance('0000000000000000', '0000000000000001'), 1);
  assert.equal(hashDistance('invalid', '0000000000000001'), 64);
  assert.throws(() => frameHash(new Uint8Array(71)));
});

test('whole-clip similarity accepts small encoding changes and rejects different scenes, order, duration and static logos', () => {
  const a = { duration: 8, frames };
  assert.equal(sameShort(a, { duration: 8.1, frames: frames.map(frame => ({ ...frame, hash: (BigInt(`0x${frame.hash}`) ^ 1n).toString(16).padStart(16, '0') })) }), true);
  assert.equal(sameShort(a, { duration: 8, frames: [...frames].reverse().map((frame, i) => ({ ...frame, time: i * 2 })) }), false);
  assert.equal(sameShort(a, { duration: 8, frames: frames.map(frame => ({ ...frame, hash: 'aaaaaaaaaaaaaaaa' })) }), false);
  assert.equal(sameShort(a, { duration: 8, frames: frames.map((frame, i) => i === 2 ? { ...frame, hash: 'aaaaaaaaaaaaaaaa' } : frame) }), false);
  assert.equal(sameShort(a, { duration: 10, frames }), false);
  assert.equal(sameShort(a, { duration: 8, frames, fingerprintVersion: 2 }), false);
  const logo = { duration: 8, frames: frames.map(frame => ({ ...frame, hash: frames[0].hash })) };
  assert.equal(sameShort(logo, logo), false);
});

test('exact duplicate does not extract frames, write MongoDB Shorts or upload to R2', async () => {
  const result = await publishUniqueShort({ hash: 'hash', duration: 8, movieId: 1 }, {
    exact: async () => 'existing', fingerprint() { throw Error('must not run'); }, candidates() { throw Error('must not run'); }, write() { throw Error('must not run'); },
  });
  assert.deepEqual(result, { status: 'duplicate', id: 'existing' });
});

test('perceptual duplicate performs zero writes and closes its candidate cursor; different scene is published once', async () => {
  let writes = 0, closed = false;
  const deps = { exact: async () => null, fingerprint: async () => frames,
    async *candidates() { try { yield { id: 'old', duration: 8, frames }; } finally { closed = true; } },
    async write(value) { assert.deepEqual(value, frames); writes++; return 'new'; } };
  assert.equal((await publishUniqueShort({ hash: 'new-hash', duration: 8, movieId: 1 }, deps)).status, 'duplicate');
  assert.equal(writes, 0); assert.equal(closed, true);
  const result = await publishUniqueShort({ hash: 'new-hash', duration: 8, movieId: 1 }, { ...deps, async *candidates() { yield { id: 'other', duration: 8, frames: frames.map(frame => ({ ...frame, hash: 'aaaaaaaaaaaaaaaa' })) }; } });
  assert.deepEqual(result, { status: 'created', id: 'new' }); assert.equal(writes, 1);
});

test('source descriptors strip expiring signatures and accept only owned video namespaces or Telegram IDs', () => {
  const config = { publicUrl: 'https://app.example', r2Endpoint: 'https://owned.r2.example', r2Bucket: 'bucket' };
  const key = `chatvideo/conversation/request/0-${'a'.repeat(64)}`;
  assert.deepEqual(shortsSource({ fileUri: `https://owned.r2.example/bucket/${key}?X-Amz-Signature=secret`, mimeType: 'video/mp4' }, config), { kind: 'r2', key });
  assert.deepEqual(shortsSource({ fileUri: `https://bucket.owned.r2.example/${key}?X-Amz-Signature=secret`, mimeType: 'video/mp4' }, config), { kind: 'r2', key });
  assert.deepEqual(shortsSource({ fileUri: 'https://app.example/api/telegram/media/123?signature=secret', mimeType: 'video/mp4' }, config), { kind: 'telegram', updateId: '123' });
  for (const url of ['https://evil.example/video.mp4', 'http://127.0.0.1/private', 'https://owned.r2.example/bucket/movieimg/private', 'https://owned.r2.example/other/' + key, 'https://owned.r2.example/bucket/shorts/private']) {
    assert.throws(() => shortsSource({ fileUri: url, mimeType: 'video/mp4' }, config));
  }
  assert.ok(Short.schema.indexes().some(([keys, options]) => keys.fileHash === 1 && options.unique));
});
