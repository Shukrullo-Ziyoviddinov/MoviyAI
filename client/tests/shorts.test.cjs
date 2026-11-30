const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript');
function load(file) { const module = { exports: {} }; new Function('exports', 'module', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(module.exports, module); return module.exports; }
const { createShortsGesture } = load('src/components/shorts/shorts-gesture.ts');
const { createShortsFeed } = load('src/components/shorts/shorts-feed.ts');

test('wheel momentum advances exactly one video and a new gesture advances the next', () => {
  const moves = [], gesture = createShortsGesture(direction => moves.push(direction));
  for (let time = 0; time < 1000; time += 20) gesture.wheel(40, time);
  assert.deepEqual(moves, [1]);
  gesture.wheel(-60, 1400); assert.deepEqual(moves, [1, -1]);
});
test('up/down swipe and arrow presses each move one clip, horizontal/short drags do nothing', () => {
  const moves = [], gesture = createShortsGesture(direction => moves.push(direction));
  gesture.swipe(0, -90, 0); gesture.swipe(0, -90, 50); // transition lock
  gesture.swipe(0, 90, 600); gesture.swipe(100, 20, 1200); gesture.swipe(0, 20, 1800);
  gesture.step(1, 2000); gesture.step(-1, 2600);
  assert.deepEqual(moves, [1, -1, 1, -1]);
});
test('each separate arrow-button click advances one clip, including rapid clicks', () => {
  const moves = [], gesture = createShortsGesture(direction => moves.push(direction));
  gesture.press(1, 0); gesture.press(1, 50); gesture.press(-1, 100);
  assert.deepEqual(moves, [1, 1, -1]);
});

test('feed paginates both ways without duplicate clips and preserves the other direction', async () => {
  const calls = [], read = async params => {
    calls.push(params);
    if (params.around) return { items: [{ id: 'b' }, { id: 'c' }], nextCursor: 'c', previousCursor: 'b', hasMore: true, hasPrevious: true };
    if (params.direction === 'previous') return { items: [{ id: 'a' }, { id: 'b' }], nextCursor: 'b', previousCursor: null, hasMore: true, hasPrevious: false };
    return { items: [{ id: 'c' }, { id: 'd' }], nextCursor: null, previousCursor: 'c', hasMore: false, hasPrevious: true };
  };
  const feed = createShortsFeed(read, 'c'); await feed.load(); await feed.load('previous'); await feed.load('next');
  assert.deepEqual(feed.getSnapshot().items.map(item => item.id), ['a', 'b', 'c', 'd']);
  assert.equal(feed.getSnapshot().hasMore, false); assert.equal(feed.getSnapshot().hasPrevious, false);
  assert.deepEqual(calls, [{ around: 'c' }, { cursor: 'b', direction: 'previous' }, { cursor: 'c', direction: 'next' }]);
});

test('cancelled feed responses cannot publish stale clips', async () => {
  let resolve;
  const feed = createShortsFeed(() => new Promise(done => { resolve = done; }));
  const pending = feed.load(); feed.cancel();
  resolve({ items: [{ id: 'late' }], hasMore: false, hasPrevious: false, nextCursor: null, previousCursor: null });
  await pending; assert.deepEqual(feed.getSnapshot().items, []);
});
