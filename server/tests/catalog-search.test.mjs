import test from 'node:test';
import assert from 'node:assert/strict';
import { searchCatalog } from '../dist/catalog-search/catalog-search.service.js';
import { normalizeCatalogQuery, encodeSearchCursor, decodeSearchCursor } from '../dist/catalog-search/catalog-search.validation.js';
import { catalogSearchFilter, readCatalogSearch } from '../dist/catalog-search/catalog-search.repository.js';
import { Movie } from '../dist/models/Movie.js';
import { fuzzyWordPattern } from '../dist/catalog-search/catalog-search-fuzzy.js';

test('typo matching handles omissions, extra letters, substitutions, swaps and Uzbek apostrophes', () => {
  for (const [query, title] of [['interstelar', 'Interstellar'], ['interstelllar', 'Interstellar'], ['matris', 'Matrix'], ['harry', 'Haryr'], ['potre', 'Poter'], ['гарри', 'Гарри'], ['потер', 'Поттер'], ["o'rgimchk", 'O\u2018rgimchak'], ['orgimchak', "O'rgimchak"]]) {
    assert.ok(new RegExp(fuzzyWordPattern(query), 'iu').test(title), `${query}: ${title}`);
  }
  assert.equal(fuzzyWordPattern('2'), null); assert.equal(fuzzyWordPattern('man'), null);
  assert.equal(fuzzyWordPattern('.*evil'), null); assert.equal(fuzzyWordPattern('a'.repeat(49)), null);
  assert.equal(new RegExp(fuzzyWordPattern('matrix'), 'iu').test('Avatar'), false);
  assert.equal(new RegExp(fuzzyWordPattern('harry'), 'iu').test('unharryable'), false);
});

test('exact results win; fallback starts only after no match and preserves its mode across pages', async () => {
  const calls = [];
  const read = async (q, after, limit, approximate) => { calls.push({ q, after, limit, approximate }); return approximate ? [{ id: after + 1 }, { id: after + 2 }] : []; };
  const first = await searchCatalog({ q: 'interstelar', limit: 1 }, read);
  assert.equal(first.approximate, true); assert.equal(first.hasMore, true);
  await searchCatalog({ q: 'interstelar', limit: 1, cursor: first.nextCursor }, read);
  assert.deepEqual(calls.map(call => [call.after, call.approximate]), [[0, false], [0, true], [1, true]]);
  let count = 0;
  const exact = await searchCatalog({ q: 'matrix' }, async () => { count++; return [{ id: 1 }]; });
  assert.equal(count, 1); assert.equal(exact.approximate, false);
  count = 0;
  await searchCatalog({ q: 'it 2' }, async () => { count++; return []; });
  assert.equal(count, 1);
});

test('search validates bounded input and binds cursors to their query', async () => {
  assert.equal(normalizeCatalogQuery('  O\u2018RGIMCHAK   odam '), "o'rgimchak odam");
  for (const query of [{}, { q: '' }, { q: '  ' }, { q: ['movie'] }, { q: 'a'.repeat(121) }, { q: 'a', limit: 25 }, { q: 'a', cursor: '!' }]) {
    await assert.rejects(searchCatalog(query, async () => []), error => error.status === 400);
  }
  const cursor = encodeSearchCursor('one', 24);
  assert.equal(decodeSearchCursor('one', cursor), 24);
  assert.throws(() => decodeSearchCursor('two', cursor), error => error.status === 400);
});

test('catalog search pages consistently and normalizes multilingual names', async () => {
  const calls = [];
  const read = async (q, after, limit) => { calls.push({ q, after, limit }); return Array.from({ length: 27 }, (_, i) => ({ id: i + 1 })).filter(row => row.id > after).slice(0, limit + 1); };
  const first = await searchCatalog({ q: '  MOVIE ' }, read);
  assert.equal(first.items.length, 24); assert.equal(first.hasMore, true);
  const last = await searchCatalog({ q: 'movie', cursor: first.nextCursor }, read);
  assert.deepEqual(last.items.map(row => row.id), [25, 26, 27]); assert.equal(last.nextCursor, null);
  assert.deepEqual(calls, [{ q: 'movie', after: 0, limit: 24 }, { q: 'movie', after: 24, limit: 24 }]);
});

test('all words participate; regex metacharacters are literals and years can match release year', () => {
  const filter = catalogSearchFilter('spider (man) 2004', 7);
  assert.equal(filter.$and.length, 3);
  assert.equal(filter.$and[1].$or[0]['title.uz'].$regex, '\\(man\\)');
  assert.deepEqual(filter.$and[2].$or.at(-1), { 'specs.year': 2004 });
  const apostrophe = catalogSearchFilter("o'rgimchak", 0).$and[0].$or[0]['title.uz'].$regex;
  assert.ok(new RegExp(apostrophe, 'i').test('O\u2018rgimchak'));
});

test('repository bounds work and returns only movie-card fields without any writes', async () => {
  const old = Movie.find, calls = {};
  const chain = { select(value) { calls.fields = value; return this; }, sort(value) { calls.sort = value; return this; }, limit(value) { calls.limit = value; return this; }, maxTimeMS(value) { calls.timeout = value; return this; }, async lean() { return []; } };
  Movie.find = value => { calls.filter = value; return chain; };
  try { await readCatalogSearch('movie', 24, 24); } finally { Movie.find = old; }
  assert.equal(calls.limit, 25); assert.equal(calls.timeout, 5000); assert.deepEqual(calls.sort, { id: 1 });
  assert.deepEqual(calls.filter.id, { $gt: 24 });
  assert.equal(calls.fields.homeImgPoster, 1); assert.equal(calls.fields['catalogIdentity.originalTitle'], 1);
  assert.equal(calls.fields.description, undefined); assert.equal(calls.fields.watchUrls, undefined);
});
