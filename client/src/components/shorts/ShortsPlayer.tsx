'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useShortsFeed } from '@/hooks/useShortsFeed';
import { createShortsGesture } from './shorts-gesture';
import { createShortsDrag } from './shorts-drag';
import { readShortsReturn, rememberShortsReturn } from './shorts-return';
import { ShortClip } from './ShortClip';
import { ShortSoundButton } from './ShortSoundButton';
import type { ClipPosition } from './shorts-playback';
import { ChevronDownIcon, CloseIcon } from '@/components/icons';
import { ShortsLoader } from './ShortsLoader';
import { useT } from '@/i18n/useT';

export function ShortsPlayer({ id, returnTo = '/shorts' }: { id: string; returnTo?: '/home' | '/shorts' }) {
  const router = useRouter(), t = useT();
  const [initialId] = useState(() => readShortsReturn(id));
  const { items, loading, loaded, error, hasMore, hasPrevious, feed } = useShortsFeed(initialId);
  const [activeId, setActiveId] = useState(initialId), [desktop, setDesktop] = useState(false);
  const [muted, setMuted] = useState(false);
  const root = useRef<HTMLDivElement>(null), touch = useRef<{ x: number; y: number } | null>(null);
  const [gesture] = useState(() => createShortsGesture());
  const [memory] = useState(() => new Map<string, ClipPosition>());
  const viewport = useRef<HTMLDivElement>(null), targets = useRef<{ pointer: number; previous?: string; next?: string } | null>(null);
  const suppressClick = useRef(false);
  const [drag] = useState(() => createShortsDrag()), [dragging, setDragging] = useState(false);
  const index = Math.max(0, items.findIndex(item => item.id === activeId));
  useEffect(() => { if (items.some(item => item.id === activeId)) rememberShortsReturn(id, activeId); }, [id, activeId, items]);
  function finishDrag(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const current = targets.current;
    if (!current || current.pointer !== event.pointerId) return;
    if (!cancelled) drag.move(event.clientX, event.clientY, performance.now());
    const result = drag.end(performance.now(), cancelled);
    targets.current = null;
    setDragging(false);
    viewport.current?.style.setProperty('--shorts-drag', '0px');
    if (result.direction) {
      const next = result.direction > 0 ? current.next : current.previous;
      if (next) setActiveId(next);
    }
    if (result.dragged && !cancelled) { suppressClick.current = true; event.preventDefault(); event.stopPropagation(); }
  }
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
    const wheel = (event: WheelEvent) => { if (targets.current || (event.target as Element).closest('[data-shorts-scroll],[data-shorts-control]')) return; event.preventDefault(); gesture.wheel(event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element?.clientHeight ?? 600 : 1), performance.now()); };
    element?.addEventListener('wheel', wheel, { passive: false });
    const key = (event: KeyboardEvent) => {
      if (targets.current || (event.target as Element).closest('input,textarea,[data-shorts-scroll],[data-shorts-control]')) return;
      if (event.key === 'Escape') router.replace(returnTo);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (!event.repeat) gesture.press(event.key === 'ArrowDown' ? 1 : -1, performance.now()); }
    };
    window.addEventListener('keydown', key);
    return () => { element?.removeEventListener('wheel', wheel); window.removeEventListener('keydown', key); };
  }, [gesture, router, returnTo]);
  return <main ref={root} data-media-strip="" className={`${desktop ? 'shorts-modal-desktop' : 'shorts-modal-mobile'} relative flex h-full min-h-0 items-center justify-center overflow-hidden bg-[#050609] text-white`}>
    <div className="contents md:absolute md:top-3 md:right-5 md:z-30 md:flex md:items-center md:gap-2">
      <ShortSoundButton muted={muted} onClick={() => {
        const video = viewport.current?.querySelector<HTMLVideoElement>('[aria-hidden="false"] video');
        if (video) video.muted = !muted;
        setMuted(value => !value);
      }} className="hidden h-11 w-11 md:flex" />
      <Link href={returnTo} replace aria-label={t('common.close')} className="absolute top-[calc(var(--tg-chrome,0px)+var(--tg-safe-pad,env(safe-area-inset-top,0px))+12px)] left-3 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 md:static"><CloseIcon size={23} color="#fff" /></Link>
    </div>
    <div ref={viewport} className="relative h-full w-full overflow-hidden bg-black md:my-3 md:aspect-[9/16] md:h-[min(90%,850px)] md:w-auto md:max-w-[calc(100%-160px)] md:rounded-2xl"
      onPointerDownCapture={event => {
        suppressClick.current = false;
        if (desktop || !event.isPrimary || event.button !== 0 || !(event.target as Element).closest('[data-shorts-surface],[data-shorts-swipe]')) return;
        if (!drag.begin(event.clientX, event.clientY, event.currentTarget.clientHeight, !!items[index - 1], !!items[index + 1], performance.now())) { event.stopPropagation(); return; }
        targets.current = { pointer: event.pointerId, previous: items[index - 1]?.id, next: items[index + 1]?.id };
      }}
      onPointerMove={event => {
        if (targets.current?.pointer !== event.pointerId) return;
        const state = drag.move(event.clientX, event.clientY, performance.now());
        if (state.dragging) { setDragging(true); event.currentTarget.style.setProperty('--shorts-drag', `${state.offset}px`); }
      }}
      onPointerUpCapture={event => finishDrag(event)} onPointerCancelCapture={event => finishDrag(event, true)}
      onClickCapture={event => { if (suppressClick.current && event.detail !== 0) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}
      onLostPointerCapture={event => { if (targets.current?.pointer === event.pointerId) finishDrag(event, true); }}
      onTouchStart={event => { if (!desktop || (event.target as Element).closest('button,a,input,[data-shorts-control]') || event.touches.length !== 1) { touch.current = null; return; } touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
      onTouchEnd={event => { const start = touch.current; touch.current = null; if (start && event.changedTouches[0]) gesture.swipe(event.changedTouches[0].clientX - start.x, event.changedTouches[0].clientY - start.y, performance.now()); }} onTouchCancel={() => { touch.current = null; }}>
      {items.map((item, position) => Math.abs(position - index) <= 1 && <div key={item.id} aria-hidden={position !== index} inert={position !== index} className={`absolute inset-0 ease-out motion-reduce:transition-none ${dragging ? 'transition-none' : desktop ? 'transition-transform duration-[450ms]' : 'transition-transform duration-[350ms]'}`} style={{ transform: `translate3d(0,calc(${(position - index) * 100}% + var(--shorts-drag, 0px)),0)` }}><ShortClip item={item} active={position === index} memory={memory} muted={muted} onMutedChange={setMuted} /></div>)}
      {!items.length && loading && <ShortsLoader />}
      {error && <button onClick={feed.retry} className="absolute top-1/2 left-1/2 z-20 -translate-x-1/2 rounded-xl bg-white/15 px-5 py-3">{t('listing.retry')}</button>}
      {loaded && !items.length && !error && <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-white/60">{t('shorts.empty')}</p>}
    </div>
    {desktop && <div className="absolute top-1/2 right-5 z-20 flex -translate-y-1/2 flex-col gap-4">
      <button aria-label={t('shorts.previous')} disabled={index === 0 && !hasPrevious} onClick={() => gesture.press(-1, performance.now())} className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25"><span className="rotate-180"><ChevronDownIcon size={27} color="#fff" /></span></button>
      <button aria-label={t('shorts.next')} disabled={index === items.length - 1 && !hasMore} onClick={() => gesture.press(1, performance.now())} className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25"><ChevronDownIcon size={27} color="#fff" /></button>
    </div>}
    {loading && items.length > 0 && <span role="status" className="absolute top-4 left-1/2 z-10 -translate-x-1/2 rounded-xl bg-black/60 px-3 py-2 text-xs">{t('common.loading')}</span>}
  </main>;
}
