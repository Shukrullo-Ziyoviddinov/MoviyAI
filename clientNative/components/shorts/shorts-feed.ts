import type { ShortVideo, ShortsPage } from '@/src/api/shorts';
type Read = (params: { cursor?: string; around?: string; direction?: 'next' | 'previous' }, signal: AbortSignal) => Promise<ShortsPage>;
export function createShortsFeed(read: Read, anchor?: string) {
  let state = { items: [] as ShortVideo[], loading: true, loaded: false, error: false, hasMore: false, hasPrevious: false };
  let next: string | null = null, previous: string | null = null, request: AbortController | null = null;
  let failed: 'initial' | 'next' | 'previous' = 'initial';
  const listeners = new Set<() => void>();
  const update = (patch: Partial<typeof state>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  async function load(direction: 'initial' | 'next' | 'previous' = 'initial') {
    if (request || direction === 'next' && !state.hasMore || direction === 'previous' && !state.hasPrevious) return;
    const controller = new AbortController(); request = controller; failed = direction; update({ loading: true, error: false });
    try {
      const page = await read(direction === 'initial' ? anchor ? { around: anchor } : {} : { cursor: (direction === 'next' ? next : previous)!, direction }, AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]));
      if (request !== controller) return;
      if (!Array.isArray(page.items) || page.hasMore && (!page.items.length || !page.nextCursor) || page.hasPrevious && (!page.items.length || !page.previousCursor)
        || direction === 'next' && page.hasMore && page.nextCursor === next || direction === 'previous' && page.hasPrevious && page.previousCursor === previous) throw Error('SHORTS_PAGE_INVALID');
      const merged = direction === 'initial' ? page.items : direction === 'previous' ? [...page.items, ...state.items] : [...state.items, ...page.items];
      const seen = new Set<string>(), items = merged.filter(item => { if (seen.has(item.id)) return false; seen.add(item.id); return true; });
      if (direction !== 'previous') next = page.nextCursor;
      if (direction !== 'next') previous = page.previousCursor;
      update({ items, loaded: true, hasMore: direction === 'previous' ? state.hasMore : page.hasMore, hasPrevious: direction === 'next' ? state.hasPrevious : page.hasPrevious });
    } catch { if (request === controller && !controller.signal.aborted) update({ error: true }); }
    finally { if (request === controller) { request = null; update({ loading: false }); } }
  }
  return { getSnapshot: () => state, subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    load, retry: () => { void load(failed); }, cancel() { const old = request; request = null; old?.abort(); } };
}
