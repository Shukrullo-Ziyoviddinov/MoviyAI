const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function load(file, mocks) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', 'module', code)(name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), module.exports, module);
  return module.exports;
}
function harness() {
  let refs = [], effects = [], refIndex = 0, effectIndex = 0, pending = [];
  const react = {
    useRef(value) { return refs[refIndex++] ??= { current: value }; },
    useEffect(callback, deps) {
      const index = effectIndex++, old = effects[index];
      if (!old || deps.some((value, i) => value !== old.deps[i])) pending.push(() => { old?.cleanup?.(); effects[index] = { deps, cleanup: callback() }; });
    },
  };
  const hook = load('src/components/common/useMobileBackClose.ts', { react }).useMobileBackClose;
  return active => { refIndex = effectIndex = 0; pending = []; const result = hook(active, () => {}); pending.forEach(fn => fn()); return result; };
}

test('selecting a movie transfers the modal entry so closing cannot navigate back from the movie', () => {
  const original = global.window;
  let pushes = 0, backs = 0;
  global.window = { history: { pushState() { pushes++; }, back() { backs++; } }, addEventListener() {}, removeEventListener() {} };
  try {
    const render = harness(), take = render(true);
    assert.equal(pushes, 1); assert.equal(take(), true);
    render(false); assert.equal(backs, 0);
    assert.equal(take(), false);
    render(true); render(false); assert.equal(backs, 1); // ordinary dismissal still works
  } finally { global.window = original; }
});

test('desktop navigation has no modal entry to consume', () => {
  assert.equal(harness()(false)(), false);
});

test('movie card passes the selected movie ID and retains normal links elsewhere', () => {
  const { MovieCard } = load('src/components/home/MovieCard.tsx', {
    react: { useState: () => [true, () => {}] },
    'next/link': { __esModule: true, default: 'movie-link' },
    '@/api/wishlist': { moviePosterUrl: () => '' },
    '@/components/icons': { BookmarkIcon: 'bookmark' },
    '@/components/theme/theme-state': { useTheme: () => ({ colors: {}, isDark: true }) },
    '@/data/homeMovies': { movieTitle: () => 'Movie' },
    '@/utils/movieDisplay': { displayMovieRating: () => ({ label: 'IMDb', value: 7 }) },
  });
  const props = { movie: { id: 8031 }, language: 'uz', saved: false, onToggleSave() {} };
  let selected = null, prevented = false;
  const tree = MovieCard({ ...props, onNavigate: id => { selected = id; } });
  const link = tree.props.children[0];
  assert.equal(link.props.href, '/movie/8031');
  link.props.onNavigate({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true); assert.equal(selected, 8031);
  assert.equal(MovieCard(props).props.children[0].props.onNavigate, undefined);
});
