'use client';
import Link from 'next/link';
import { ShortThumbnail } from '@/components/shorts/ShortThumbnail';
import { useEffect, useRef } from 'react';
import { useShortsFeed } from '@/hooks/useShortsFeed';
import { useTheme } from '@/components/theme/theme-state';
import { PlayIcon } from '@/components/icons';
import { BottomNav } from '@/components/nav/BottomNav';
import { useT } from '@/i18n/useT';
import { MovieCardSkeleton } from '@/components/home/MovieCard';
export function ShortsPage() {
  const { items, loading, loaded, error, hasMore, feed } = useShortsFeed();
  const { colors } = useTheme(), t = useT(), root = useRef<HTMLDivElement>(null), sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasMore || loading || error || !sentinel.current) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) void feed.load('next'); }, { root: root.current, rootMargin: '160px' });
    observer.observe(sentinel.current); return () => observer.disconnect();
  }, [hasMore, loading, error, feed]);
  return <main className="relative h-full min-h-0 overflow-hidden" style={{ backgroundColor: colors.bg, color: colors.text }}>
    <div ref={root} className="no-scrollbar h-full overflow-y-auto px-4 pb-[100px] md:px-8 md:pb-8" style={{ paddingTop: 'calc(var(--tg-chrome, 0px) + var(--tg-safe-pad, env(safe-area-inset-top, 0px)) + 12px)' }}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4" aria-busy={loading}>
        {items.map(item => <Link key={item.id} prefetch={false} href={`/shorts/${item.id}`} className="group relative aspect-[2/3] overflow-hidden rounded-2xl border bg-black" style={{ borderColor: colors.borderSoft }}>
          <ShortThumbnail key={item.thumbnailUrl} item={item} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent px-3 pt-12 pb-4"><span className="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15"><PlayIcon size={14} /></span><p className="truncate text-sm font-semibold text-white">{item.title}</p></div>
        </Link>)}
        {loading && Array.from({ length: items.length ? 4 : 12 }, (_, i) => <MovieCardSkeleton key={`skeleton-${i}`} grid posterOnly posterClassName="aspect-[2/3]" />)}
      </div>
      {loaded && !items.length && !error && <p className="py-24 text-center" style={{ color: colors.textMuted }}>{t('shorts.empty')}</p>}
      {error && <button className="mx-auto my-6 block rounded-xl px-5 py-3" style={{ backgroundColor: colors.panelSoft }} onClick={feed.retry}>{t('listing.retry')}</button>}
      {hasMore && !error && <div ref={sentinel} className="py-5 text-center"><button disabled={loading} onClick={() => void feed.load('next')}>{t(loading ? 'common.loading' : 'listing.more')}</button></div>}
    </div><BottomNav />
  </main>;
}
