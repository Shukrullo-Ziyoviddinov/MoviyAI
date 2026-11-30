"use client";
import { useEffect, useRef, useState } from 'react';
import { MovieCard, MovieCardSkeleton } from '@/components/home/MovieCard';
import { useCatalogSearch } from '@/hooks/useCatalogSearch';
import { useLanguage } from '@/components/language/language-state';
import { useTheme } from '@/components/theme/theme-state';
import { useAuth } from '@/components/auth/auth-state';
import { useT } from '@/i18n/useT';
import { fetchWishlistIds, toggleWishlistMovie } from '@/api/wishlist';
import { useWishlistRevision } from '@/hooks/useWishlistRevision';
import { SearchIcon } from '@/components/icons';

export function CatalogSearchResults({ query, active, onNavigate }: { query: string; active: boolean; onNavigate: (id: number) => void }) {
  const { items, loading, loaded, error, hasMore, approximate, search } = useCatalogSearch(query, active);
  const { language } = useLanguage(), { colors } = useTheme(), { token, requireAuth } = useAuth(), t = useT();
  const revision = useWishlistRevision();
  const [saved, setSaved] = useState<{ owner: string | null; ids: number[] } | null>(null);
  const savedIds = saved?.owner === token ? saved.ids : [];
  const saving = useRef(new Set<number>()), root = useRef<HTMLDivElement>(null), sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    fetchWishlistIds().then(ids => { if (alive) setSaved({ owner: token, ids }); }).catch(() => { if (alive) setSaved({ owner: token, ids: [] }); });
    return () => { alive = false; };
  }, [token, revision]);
  useEffect(() => {
    const target = sentinel.current;
    if (!active || !loaded || loading || error || !hasMore || !target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) search.loadMore(); }, { root: root.current, rootMargin: '160px' });
    observer.observe(target); return () => observer.disconnect();
  }, [search, active, loaded, loading, error, hasMore]);
  async function toggle(id: number) {
    if (!requireAuth() || saving.current.has(id)) return;
    saving.current.add(id);
    try {
      const result = await toggleWishlistMovie(id);
      setSaved(old => old?.owner === token ? { owner: token, ids: result.saved ? [...new Set([...old.ids, id])] : old.ids.filter(value => value !== id) } : old);
    } catch { /* Preserve the saved state on failure. */ }
    finally { saving.current.delete(id); }
  }
  return <section ref={root} className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-2.5 pb-8" aria-label={t('catalogSearch.results')}>
    <h2 className="mb-3 text-lg font-bold" style={{ color: colors.text }}>{t('catalogSearch.results')}</h2>
    {approximate && items.length > 0 && <p className="mb-3 text-sm" style={{ color: colors.textMuted }}>{t('catalogSearch.suggestion')}</p>}
    <div className="grid grid-cols-3 gap-x-3 gap-y-2 md:grid-cols-4" aria-busy={loading}>
      {items.map(movie => <MovieCard key={movie.id} movie={movie} grid language={language} saved={savedIds.includes(movie.id)} onNavigate={onNavigate} onToggleSave={id => void toggle(id)} />)}
      {loading && Array.from({ length: 12 }, (_, index) => <MovieCardSkeleton key={`search-skeleton-${index}`} grid />)}
    </div>
    {loaded && !loading && !items.length && !error && <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 px-5 py-8 text-center"><SearchIcon size={52} color={colors.textMuted} /><p className="max-w-[280px] text-[15px] leading-6 font-medium" style={{ color: colors.textMuted }}>{t('catalogSearch.empty')}</p></div>}
    {error && <p role="alert" className="mt-3 text-center text-sm" style={{ color: colors.textMuted }}>{t('catalogSearch.error')}</p>}
    {error && <button type="button" onClick={search.retry} className="mx-auto mt-3 block rounded-xl px-4 py-3" style={{ backgroundColor: colors.panelSoft, color: colors.text }}>{t('listing.retry')}</button>}
    {loaded && hasMore && !error && <div ref={sentinel} className="py-2"><button type="button" disabled={loading} onClick={search.loadMore} className="mx-auto block rounded-xl px-4 py-3" style={{ backgroundColor: colors.panelSoft, color: colors.text }}>{t(loading ? 'common.loading' : 'listing.more')}</button></div>}
  </section>;
}
