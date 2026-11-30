'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useShortsFeed } from '@/hooks/useShortsFeed';
import { createShortsGesture } from './shorts-gesture';
import { refreshShort, type ShortVideo } from '@/api/shorts';
import { ChevronDownIcon, CloseIcon, PlayIcon } from '@/components/icons';
import { useT } from '@/i18n/useT';

function ShortClip({ item, active }: { item: ShortVideo; active: boolean }) {
  const ref = useRef<HTMLVideoElement>(null), [source, setSource] = useState(item.videoUrl), [failed, setFailed] = useState(false);
  const refreshed = useRef(false), t = useT();
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (active) void video.play().catch(() => {});
    else { video.pause(); video.currentTime = 0; }
    return () => { video.pause(); };
  }, [active, source]);
  useEffect(() => {
    const video = ref.current;
    const visibility = () => { if (document.hidden) video?.pause(); else if (active) void video?.play().catch(() => {}); };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [active]);
  return <>
    <video ref={ref} src={source} poster={item.thumbnailUrl} controls={active} muted playsInline loop preload={active ? 'auto' : 'none'} className="h-full w-full object-contain" onError={() => {
      if (refreshed.current) { setFailed(true); return; }
      refreshed.current = true;
      void refreshShort(item.id, AbortSignal.timeout(15000)).then(next => setSource(next.videoUrl)).catch(() => setFailed(true));
    }} />
    {failed && <p role="alert" className="absolute inset-x-4 top-1/2 rounded-xl bg-black/80 p-4 text-center text-sm">{t('shorts.playError')}</p>}
    <div className="pointer-events-none absolute inset-x-0 bottom-12 bg-gradient-to-t from-black/85 to-transparent px-5 pt-12 pb-4">
      <Link href={`/movie/${item.movieId}`} className="pointer-events-auto text-lg font-bold text-white underline-offset-4 hover:underline">{item.title}</Link>
      {item.description && <p className="mt-2 line-clamp-2 text-sm leading-5 text-white/75">{item.description}</p>}
    </div>
  </>;
}

export function ShortsPlayer({ id }: { id: string }) {
  const router = useRouter(), t = useT();
  const { items, loading, loaded, error, hasMore, hasPrevious, feed } = useShortsFeed(id);
  const [activeId, setActiveId] = useState(id), [desktop, setDesktop] = useState(false);
  const root = useRef<HTMLDivElement>(null), touch = useRef<{ x: number; y: number } | null>(null);
  const [gesture] = useState(() => createShortsGesture());
  const index = Math.max(0, items.findIndex(item => item.id === activeId));
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const update = () => setDesktop(media.matches), frame = requestAnimationFrame(update);
    media.addEventListener('change', update); return () => { cancelAnimationFrame(frame); media.removeEventListener('change', update); };
  }, []);
  useEffect(() => {
    gesture.setMove(direction => {
      const next = items[index + direction];
      if (next) setActiveId(next.id);
      else if (direction > 0 && hasMore) void feed.load('next');
      else if (direction < 0 && hasPrevious) void feed.load('previous');
    });
  }, [items, index, hasMore, hasPrevious, feed, gesture]);
  useEffect(() => {
    if (loading || error || !loaded) return;
    if (index < 3 && hasPrevious) void feed.load('previous');
    else if (index >= items.length - 3 && hasMore) void feed.load('next');
  }, [index, items.length, hasMore, hasPrevious, loading, loaded, error, feed]);
  useEffect(() => {
    const element = root.current;
    const wheel = (event: WheelEvent) => { event.preventDefault(); gesture.wheel(event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element?.clientHeight ?? 600 : 1), performance.now()); };
    element?.addEventListener('wheel', wheel, { passive: false });
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') router.push('/shorts');
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (!event.repeat) gesture.press(event.key === 'ArrowDown' ? 1 : -1, performance.now()); }
    };
    window.addEventListener('keydown', key);
    return () => { element?.removeEventListener('wheel', wheel); window.removeEventListener('keydown', key); };
  }, [gesture, router]);
  return <main ref={root} data-media-strip="" className={`${desktop ? 'shorts-modal-desktop' : 'shorts-modal-mobile'} relative flex h-full min-h-0 items-center justify-center overflow-hidden bg-[#050609] text-white`} style={{ paddingTop: 'calc(var(--tg-chrome, 0px) + var(--tg-safe-pad, env(safe-area-inset-top, 0px)))', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
    <Link href="/shorts" aria-label={t('common.close')} className="absolute top-[calc(var(--tg-chrome,0px)+var(--tg-safe-pad,env(safe-area-inset-top,0px))+12px)] right-3 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-black/60"><CloseIcon size={23} color="#fff" /></Link>
    <div className="relative h-full w-full overflow-hidden bg-black md:my-3 md:aspect-[9/16] md:h-[min(90%,850px)] md:w-auto md:max-w-[calc(100%-160px)] md:rounded-2xl" style={{ touchAction: 'pan-x' }}
      onTouchStart={event => { if ((event.target as Element).closest('button,a') || event.touches.length !== 1) { touch.current = null; return; } touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
      onTouchEnd={event => { const start = touch.current; touch.current = null; if (start && event.changedTouches[0]) gesture.swipe(event.changedTouches[0].clientX - start.x, event.changedTouches[0].clientY - start.y, performance.now()); }} onTouchCancel={() => { touch.current = null; }}>
      {items.map((item, position) => Math.abs(position - index) <= 1 && <div key={item.id} aria-hidden={position !== index} inert={position !== index} className="absolute inset-0 transition-transform duration-[450ms] ease-out motion-reduce:transition-none" style={{ transform: `translate3d(0,${(position - index) * 100}%,0)` }}><ShortClip item={item} active={position === index} /></div>)}
      {!items.length && loading && <div className="absolute inset-0 flex animate-pulse items-center justify-center bg-white/5"><PlayIcon size={42} /></div>}
      {error && <button onClick={feed.retry} className="absolute top-1/2 left-1/2 z-20 -translate-x-1/2 rounded-xl bg-white/15 px-5 py-3">{t('listing.retry')}</button>}
      {loaded && !items.length && !error && <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-white/60">{t('shorts.empty')}</p>}
    </div>
    {desktop && <div className="absolute top-1/2 right-5 z-20 flex -translate-y-1/2 flex-col gap-4 lg:right-[8%]">
      <button aria-label={t('shorts.previous')} disabled={index === 0 && !hasPrevious} onClick={() => gesture.press(-1, performance.now())} className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25"><span className="rotate-180"><ChevronDownIcon size={27} color="#fff" /></span></button>
      <button aria-label={t('shorts.next')} disabled={index === items.length - 1 && !hasMore} onClick={() => gesture.press(1, performance.now())} className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25"><ChevronDownIcon size={27} color="#fff" /></button>
    </div>}
    {loading && items.length > 0 && <span role="status" className="absolute top-4 left-4 z-10 rounded-xl bg-black/60 px-3 py-2 text-xs">{t('common.loading')}</span>}
  </main>;
}
