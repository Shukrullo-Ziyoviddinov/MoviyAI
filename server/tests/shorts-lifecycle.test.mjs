import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveShortMovie } from '../dist/shorts/shorts-movie.js';
import { releaseShortsSource } from '../dist/shorts/shorts-source-cleanup.js';
import { sameShort } from '../dist/shorts/shorts-fingerprint.js';
const movie = { catalogId: 42, title: 'Spider-Man 2', titleUz: "O'rgimchak odam 2", titleRu: null, year: 2004, confidence: 'high', sources: [] };

test('existing movie ID is verified; wrong title/year/ID cannot attach an unrelated film', async () => {
  let lookups = 0;
  const deps = { get: async () => ({ id: 42, title: { uz: movie.titleUz }, specs: { year: 2004 } }), match: async () => { lookups++; return { status: 'not-found' }; } };
  assert.equal(await resolveShortMovie(movie, deps), 42); assert.equal(lookups, 0);
  assert.equal(await resolveShortMovie({ ...movie, year: 2002 }, deps), null);
  assert.equal(await resolveShortMovie({ ...movie, title: 'Avatar', titleUz: null }, deps), null);
  assert.equal(await resolveShortMovie(movie, { ...deps, get: async () => null, match: async () => ({ status: 'existing', id: 123, method: 'title-year' }) }), 123);
  const source = { title: 'Spider-Man 2', url: 'https://www.imdb.com/title/tt0316654/' };
  assert.equal(await resolveShortMovie({ ...movie, identitySources: [source] }, { ...deps, get: async () => ({ id: 42, title: { uz: movie.titleUz }, specs: { year: 2004 }, catalogIdentity: { imdbId: 'tt0145487' } }) }), null);
});

function harness() {
  const id = 'a'.repeat(64), key = `videoimport/${id}/${'b'.repeat(64)}.mp4`;
  const row = { _id: id, ownerKind: 'telegram', status: 'completed', r2Key: key, reservedKeys: [key], leaseToken: '', deletedAt: null };
  const recognition = { status: 'completed', result: { text: 'Saved answer', movie }, leaseToken: '', deletedAt: null };
  const calls = [], now = new Date(); let published = true, fail = false;
  const deps = {
    published: async () => published,
    getImport: async () => { calls.push('read-import'); return row; }, getRecognition: async () => recognition,
    remove: async key => { if (fail) throw Error('R2 unavailable'); calls.push(key); },
    markReleased: async (id, when) => { assert.equal(id, row._id); row.shortsMediaReleasedAt = when; calls.push('mark'); },
    now: () => now,
  };
  return { row, recognition, calls, now, deps, source: { kind: 'r2', key }, published(value) { published = value; }, fail(value) { fail = value; } };
}

test('Telegram direct video and user chat video are never removed by Shorts source cleanup', async () => {
  const h = harness(), signal = AbortSignal.timeout(10000);
  assert.equal(await releaseShortsSource({ kind: 'telegram', updateId: '7' }, 'short', signal, h.deps), true);
  assert.equal(await releaseShortsSource({ kind: 'r2', key: `chatvideo/chat/request/0-${'c'.repeat(64)}` }, 'short', signal, h.deps), true);
  assert.deepEqual(h.calls, []);
  h.row.ownerKind = 'user';
  assert.equal(await releaseShortsSource(h.source, 'short', signal, h.deps), true);
  assert.deepEqual(h.calls, ['read-import']);
});

test('only the temporary Telegram URL import is deleted; cached answer and source identity remain reusable', async () => {
  const h = harness(), before = structuredClone(h.recognition), key = h.row.r2Key;
  assert.equal(await releaseShortsSource(h.source, 'published-short', AbortSignal.timeout(10000), h.deps), true);
  assert.deepEqual(h.calls, ['read-import', key, 'mark']);
  assert.equal(h.row.r2Key, key); assert.deepEqual(h.recognition, before);
  assert.equal(h.row.shortsMediaReleasedAt, h.now);
  await releaseShortsSource(h.source, 'published-short', AbortSignal.timeout(10000), h.deps);
  assert.equal(h.calls.filter(value => value === key).length, 1);
  assert.equal(h.calls.some(value => value.startsWith('shorts/')), false);
});

test('unpublished Shorts, missing result or active leases cannot cause premature media deletion', async () => {
  for (const scenario of ['unpublished', 'result', 'import-lease', 'analysis-lease']) {
    const h = harness();
    if (scenario === 'unpublished') h.published(false);
    if (scenario === 'result') h.recognition.result = null;
    if (scenario === 'import-lease') Object.assign(h.row, { leaseToken: 'busy', leaseUntil: new Date(+h.now + 60000) });
    if (scenario === 'analysis-lease') Object.assign(h.recognition, { leaseToken: 'busy', leaseUntil: new Date(+h.now + 60000) });
    assert.equal(await releaseShortsSource(h.source, 'short', AbortSignal.timeout(10000), h.deps), false);
    assert.equal(h.calls.includes(h.row.r2Key), false); assert.equal(h.calls.includes('mark'), false);
  }
});

test('failed R2 deletion remains retryable; an unexpected Shorts key is rejected before deleting anything', async () => {
  const h = harness(); h.fail(true);
  await assert.rejects(releaseShortsSource(h.source, 'short', AbortSignal.timeout(10000), h.deps));
  assert.equal(h.row.shortsMediaReleasedAt, undefined);
  h.fail(false); assert.equal(await releaseShortsSource(h.source, 'short', AbortSignal.timeout(10000), h.deps), true);
  const bad = harness(); bad.row.reservedKeys.push(`shorts/${'c'.repeat(64)}/video.mp4`);
  await assert.rejects(releaseShortsSource(bad.source, 'short', AbortSignal.timeout(10000), bad.deps), /SHORTS_IMPORT_CLEANUP_KEY/);
  assert.deepEqual(bad.calls, ['read-import']);
});

test('subsecond frames still require chronological matching; malformed fingerprints are rejected', () => {
  const frames = ['000000000000ffff', '00000000ffff0000', 'ffff000000000000'].map((hash, i) => ({ time: i / 10, hash }));
  assert.equal(sameShort({ duration: 0.3, frames }, { duration: 0.3, frames }), true);
  assert.equal(sameShort({ duration: 0.3, frames }, { duration: 0.3, frames: [...frames].reverse().map((frame, i) => ({ ...frame, time: i / 10 })) }), false);
  assert.equal(sameShort({ duration: NaN, frames }, { duration: 0.3, frames }), false);
  assert.equal(sameShort({ duration: 0.3, frames: null }, { duration: 0.3, frames }), false);
});
