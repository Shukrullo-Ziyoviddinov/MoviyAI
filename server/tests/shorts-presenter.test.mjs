import test from 'node:test';
import assert from 'node:assert/strict';
import { presentShorts } from '../dist/shorts/shorts-presenter.js';
test('Shorts page joins only its linked movie IDs in one query and retains each clip association', async () => {
  const calls = [], film = { id: 42, title: { uz: 'Film' }, homeImgPoster: 'poster.jpg', genre: { uz: ['Drama'] }, ratingImdb: null, ratingKinopoisk: 7.4 };
  const rows = [42, 42, 99].map((movieId, index) => ({ _id: String(index), movieId, title: 'Clip', description: '', duration: 20, videoKey: `video-${index}`, thumbnailKey: '', manualPoster: 'cover' }));
  const result = await presentShorts(rows, { movies: async ids => { calls.push(ids); return [film]; }, sign: async key => `signed:${key}` });
  assert.deepEqual(calls, [[42, 99]]);
  assert.equal(result[0].movie, film); assert.equal(result[1].movie.id, 42); assert.equal(result[2].movie, null);
  assert.equal(result[0].videoKey, undefined); assert.equal(result[0].videoUrl, 'signed:video-0');
  assert.equal(result[0].thumbnailUrl, 'cover'); assert.equal(result[0].movie.ratingKinopoisk, 7.4);
});
test('empty Shorts results do not query the movie collection', async () => {
  assert.deepEqual(await presentShorts([], { movies: async () => { throw Error('unnecessary query'); }, sign: async () => '' }), []);
});
