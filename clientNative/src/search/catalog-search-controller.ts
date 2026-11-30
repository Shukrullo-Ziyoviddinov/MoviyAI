type Page<T> = { items: T[]; nextCursor: string | null; hasMore: boolean; approximate?: boolean };
type Read<T> = (query: string, cursor: string | null, signal: AbortSignal) => Promise<Page<T>>;
type State<T> = { query: string; items: T[]; cursor: string | null; loaded: boolean; loading: boolean; hasMore: boolean; error: boolean; approximate: boolean };

/** Debounced and cancellable; no storage, history or AI side effects. */
export function createCatalogSearch<T extends { id: number }>(read: Read<T>) {
  let state: State<T> = { query: '', items: [], cursor: null, loaded: false, loading: false, hasMore: false, error: false, approximate: false };
  let active: AbortController | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const update = (patch: Partial<State<T>>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  function cancel() { clearTimeout(timer); timer = undefined; const request = active; active = null; request?.abort(); if (state.loading) update({ loading: false }); }
  async function load() {
    if (active || !state.query || state.loaded && !state.hasMore) return;
    clearTimeout(timer); timer = undefined;
    const request = new AbortController(), query = state.query, cursor = state.cursor; active = request;
    update({ loading: true, error: false });
    try {
      const page = await read(query, cursor, request.signal);
      if (active !== request) return;
      if (!Array.isArray(page.items) || typeof page.hasMore !== 'boolean' || page.hasMore && (!page.items.length || !page.nextCursor || page.nextCursor === cursor)) throw Error('Invalid search page');
      const seen = new Set(state.items.map(item => item.id));
      update({ items: [...state.items, ...page.items.filter(item => { if (seen.has(item.id)) return false; seen.add(item.id); return true; })],
        cursor: page.nextCursor, loaded: true, hasMore: page.hasMore, approximate: page.approximate === true, error: false });
    } catch { if (active === request && !request.signal.aborted) update({ error: true }); }
    finally { if (active === request) { active = null; update({ loading: false }); } }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start(raw: string) {
      cancel(); const query = raw.replace(/\s+/g, ' ').trim();
      update({ query, items: [], cursor: null, loaded: false, loading: !!query, hasMore: !!query, approximate: false, error: false });
      if (query) timer = setTimeout(() => { void load(); }, 300);
    },
    cancel, retry: () => { void load(); },
    loadMore() { if (state.loaded && state.hasMore && !state.error) void load(); },
  };
}
