'use client';
import Link from 'next/link';
import { ShortThumbnail } from '@/components/shorts/ShortThumbnail';
import { useEffect, useState } from 'react';
import { fetchLatestShorts, type ShortVideo } from '@/api/shorts';
import { HorizontalScroll } from '@/components/common/HorizontalScroll';
import { movieCardWidth, moviePosterHeight, MovieCardSkeleton } from './MovieCard';
import { ChevronRightIcon, PlayIcon } from '@/components/icons';
import { useTheme } from '@/components/theme/theme-state';
import { useT } from '@/i18n/useT';

export function HomeShortsRow({ initialItems }: { initialItems: ShortVideo[] | null }) {
  const { colors } = useTheme(), t = useT();
  const [live, setLive] = useState<{ source: ShortVideo[] | null; items: ShortVideo[] } | null>(null);
  const [error, setError] = useState(false), [attempt, setAttempt] = useState(0);
  const items = live?.source === initialItems ? live.items : initialItems;
  useEffect(() => {
    let alive = true, request: AbortController | null = null;
    const refresh = async () => {
      if (request || document.hidden) return;
      const controller = new AbortController(); request = controller;
      try {
        const next = await fetchLatestShorts(AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]));
        if (alive) { setLive({ source: initialItems, items: next }); setError(false); }
      } catch { if (alive && !controller.signal.aborted) setError(true); }
      finally { if (request === controller) request = null; }
    };
    if (initialItems === null || attempt) void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 60000);
    window.addEventListener('focus', refresh);
    return () => { alive = false; request?.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [initialItems, attempt]);
  if (items?.length === 0) return null;
  return <section className="mb-[18px] md:mb-5">
    <h2 className="mb-3 px-4 text-[18px] font-bold md:mb-3.5 md:text-[20px]" style={{ color: colors.text }}>
      <Link href="/shorts" prefetch={false} className="flex w-full items-center justify-between gap-3">{t('shorts.title')}<ChevronRightIcon size={22} color={colors.text} /></Link>
    </h2>
    <HorizontalScroll className="gap-3 px-4 md:gap-3.5">
      {items?.map(item => <Link key={item.id} href={`/shorts/${item.id}?from=home`} prefetch={false} className={`${movieCardWidth} mb-[14px] min-w-0 shrink-0 md:mb-4`}>
        <div className={`${moviePosterHeight} relative overflow-hidden rounded-[14px] md:rounded-[16px]`} style={{ backgroundColor: colors.panelSoft }}>
          <ShortThumbnail key={item.thumbnailUrl} item={item} className="h-full w-full object-cover" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/10"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45"><PlayIcon size={21} color="#fff" /></span></span>
        </div>
        <div className="mt-2 h-[22px] md:h-6"><p className="truncate text-[15px] leading-[18px] font-semibold md:text-[16px] md:leading-5" style={{ color: colors.text }}>{item.title}</p></div>
      </Link>)}
      {items === null && !error && Array.from({ length: 3 }, (_, index) => <MovieCardSkeleton key={index} />)}
    </HorizontalScroll>
    {error && items === null && <div className="px-4 py-3"><button type="button" onClick={() => { setError(false); setAttempt(value => value + 1); }} className="rounded-xl px-4 py-2 text-sm" style={{ color: colors.text, backgroundColor: colors.panelSoft }}>{t('listing.retry')}</button></div>}
  </section>;
}
