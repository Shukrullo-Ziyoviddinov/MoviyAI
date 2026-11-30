'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { useShortsFeed } from '@/hooks/useShortsFeed';
import { useTheme } from '@/components/theme/theme-state';
import { FilmIcon, PlayIcon } from '@/components/icons';
import { BottomNav } from '@/components/nav/BottomNav';
import { useT } from '@/i18n/useT';
export function ShortsPage() {
  const { items, loading, loaded, error, hasMore, feed } = useShortsFeed();
  const { colors } = useTheme(), t = useT(), root = useRef<HTMLDivElement>(null), sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasMore || loading || error || !sentinel.current) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) void feed.load('next'); }, { root: root.current, rootMargin: '300px' });
    observer.observe(sentinel.current); return () => observer.disconnect();
  }, [hasMore, loading, error, feed]);
  return <main className="relative h-full min-h-0 overflow-hidden" style={{ backgroundColor: colors.bg, color: colors.text }}>
    <div ref={root} className="no-scrollbar h-full overflow-y-auto px-4 pb-[100px] md:px-8 md:pb-8" style={{ paddingTop: 'calc(var(--tg-chrome, 0px) + var(--tg-safe-pad, env(safe-area-inset-top, 0px)) + 24px)' }}>
      <h1 className="mb-6 flex items-center gap-3 text-2xl font-bold"><FilmIcon size={27} color={colors.accent} />{t('shorts.title')}</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {items.map(item => <Link key={item.id} href={`/shorts/${item.id}`} className="group relative aspect-[9/16] overflow-hidden rounded-2xl border bg-black" style={{ borderColor: colors.borderSoft }}>
          <img src={item.thumbnailUrl} alt={item.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent px-3 pt-12 pb-4"><span className="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15"><PlayIcon size={14} /></span><p className="line-clamp-2 text-sm font-semibold text-white">{item.title}</p></div>
        </Link>)}
        {loading && Array.from({ length: 8 }, (_, i) => <div key={`skeleton-${i}`} className="aspect-[9/16] animate-pulse rounded-2xl" style={{ backgroundColor: colors.panelSoft }} />)}
      </div>
      {loaded && !items.length && !error && <p className="py-24 text-center" style={{ color: colors.textMuted }}>{t('shorts.empty')}</p>}
      {error && <button className="mx-auto my-6 block rounded-xl px-5 py-3" style={{ backgroundColor: colors.panelSoft }} onClick={feed.retry}>{t('listing.retry')}</button>}
      {hasMore && !error && <div ref={sentinel} className="py-5 text-center"><button disabled={loading} onClick={() => void feed.load('next')}>{t(loading ? 'common.loading' : 'listing.more')}</button></div>}
    </div><BottomNav />
  </main>;
}
