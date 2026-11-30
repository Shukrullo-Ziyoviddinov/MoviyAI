const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const source = 'src/components/search/catalog-search-controller.ts';
function controller(read) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(source, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('exports', 'module', code)(module.exports, module);
  return module.exports.createCatalogSearch(read);
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('typing is debounced; superseded responses and cleared queries cannot restore old results', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  const search = controller((query, cursor, signal) => new Promise(resolve => calls.push({ query, cursor, signal, resolve })));
  search.start('old'); t.mock.timers.tick(200);
  search.start('Spider Man'); t.mock.timers.tick(299);
  assert.equal(calls.length, 0);
  t.mock.timers.tick(1); assert.equal(calls[0].query, 'Spider Man');
  search.start('Harry Potter'); assert.equal(calls[0].signal.aborted, true);
  t.mock.timers.tick(300);
  calls[1].resolve({ items: [{ id: 2 }], nextCursor: null, hasMore: false }); await tick();
  calls[0].resolve({ items: [{ id: 1 }], nextCursor: null, hasMore: false }); await tick();
  assert.deepEqual(search.getSnapshot().items, [{ id: 2 }]);
  search.start('   '); t.mock.timers.tick(1000);
  assert.equal(calls.length, 2); assert.deepEqual(search.getSnapshot().items, []);
  assert.equal(search.getSnapshot().loading, false);
});

test('paging coalesces scroll events, retries the same cursor and deduplicates results', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  const search = controller(async (_, cursor) => {
    calls.push(cursor);
    if (calls.length === 1) return { items: [{ id: 1 }], nextCursor: 'next', hasMore: true };
    if (calls.length === 2) throw Error('offline');
    return { items: [{ id: 1 }, { id: 2 }], nextCursor: null, hasMore: false };
  });
  search.start('movie'); t.mock.timers.tick(300); await tick();
  search.loadMore(); search.loadMore(); await tick();
  assert.deepEqual(search.getSnapshot().items, [{ id: 1 }]); assert.equal(search.getSnapshot().error, true);
  search.retry(); await tick(); search.loadMore(); await tick();
  assert.deepEqual(calls, [null, 'next', 'next']);
  assert.deepEqual(search.getSnapshot().items, [{ id: 1 }, { id: 2 }]);
});

test('web and native share the same cancellable paging rules; text search has no media-history writes', () => {
  assert.equal(fs.readFileSync(source, 'utf8'), fs.readFileSync('../clientNative/src/search/catalog-search-controller.ts', 'utf8'));
  for (const file of ['src/api/catalog-search.ts', '../clientNative/src/api/catalog-search.ts']) {
    const code = fs.readFileSync(file, 'utf8');
    assert.match(code, /\/api\/catalog-search/); assert.doesNotMatch(code, /media-search|conversations|\.post\(|method:\s*['"]POST/);
  }
  assert.match(fs.readFileSync('src/components/search/CatalogSearchResults.tsx', 'utf8'), /grid-cols-3.*md:grid-cols-4/);
});

test('suggestion label follows the returned page and clears on a new query', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const search = controller(async () => ({ items: [{ id: 1 }], hasMore: false, nextCursor: null, approximate: true }));
  search.start('interstelar'); t.mock.timers.tick(300); await tick();
  assert.equal(search.getSnapshot().approximate, true);
  search.start('matrix'); assert.equal(search.getSnapshot().approximate, false);
  search.cancel();
});
