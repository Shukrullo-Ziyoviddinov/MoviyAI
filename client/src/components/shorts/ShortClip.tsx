'use client';
import { useEffect, useRef, useState } from 'react';
import { refreshShort, type ShortVideo } from '@/api/shorts';
import { PlayIcon } from '@/components/icons';
import { useT } from '@/i18n/useT';
import { ShortMovieInfo } from './ShortMovieInfo';
import { ShortProgress } from './ShortProgress';
import { isShortTap, toggleShort, type ClipPosition, type TapStart } from './shorts-playback';

export function ShortClip({ item, active, memory, muted, onMutedChange }: { item: ShortVideo; active: boolean; memory: Map<string, ClipPosition>; muted: boolean; onMutedChange: (muted: boolean) => void }) {
  const ref = useRef<HTMLVideoElement>(null), tap = useRef<TapStart | null>(null);
  const [source, setSource] = useState(item.videoUrl), [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(true), [expanded, setExpanded] = useState(false);
  const descriptionRef = useRef<HTMLSpanElement>(null), [descriptionHeight, setDescriptionHeight] = useState(0);
  const refreshed = useRef(false), userPaused = useRef(false), t = useT();
  useEffect(() => {
    const text = descriptionRef.current;
    if (!text) return;
    const measure = () => setDescriptionHeight(text.scrollHeight);
    const frame = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [item.description]);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const saved = memory.get(item.id);
    userPaused.current = saved?.paused ?? false;
    const restore = () => {
      if (saved && Number.isFinite(video.duration) && saved.time < video.duration) video.currentTime = saved.time;
      if (active && !userPaused.current && !document.hidden) void video.play().catch(() => {});
    };
    if (video.readyState >= 1) restore();
    else video.addEventListener('loadedmetadata', restore, { once: true });
    if (!active) video.pause();
    return () => {
      memory.set(item.id, { time: video.currentTime || 0, paused: userPaused.current });
      video.pause(); video.removeEventListener('loadedmetadata', restore);
    };
  }, [item.id, memory, active, source]);
  useEffect(() => {
    const video = ref.current;
    const visibility = () => { if (document.hidden) video?.pause(); else if (active && !userPaused.current) void video?.play().catch(() => {}); };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [active]);
  function toggle() {
    const video = ref.current;
    if (!active || !video || failed) return;
    userPaused.current = !video.paused;
    memory.set(item.id, { time: video.currentTime || 0, paused: userPaused.current });
    void toggleShort(video).catch(() => { userPaused.current = true; setPaused(true); });
  }
  return <>
    <video ref={ref} src={source} poster={item.thumbnailUrl} muted={muted} playsInline loop preload={active ? 'auto' : 'none'} className="h-full w-full object-contain object-center"
      onPlay={() => setPaused(false)} onPause={() => setPaused(true)}
      onError={() => {
        if (refreshed.current) { setFailed(true); return; }
        refreshed.current = true;
        void refreshShort(item.id, AbortSignal.timeout(15000)).then(next => setSource(next.videoUrl)).catch(() => setFailed(true));
      }} />
    <div role="button" data-shorts-surface tabIndex={active ? 0 : -1} aria-label={t(paused ? 'shorts.play' : 'shorts.pause')} style={{ touchAction: 'none' }}
      className="absolute inset-0 z-10 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        tap.current = { x: event.clientX, y: event.clientY, time: performance.now() };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => { const start = tap.current; if (start && (Math.abs(event.clientY - start.y) > 6 || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10)) tap.current = null; }}
      onPointerCancel={() => { tap.current = null; }}
      onPointerUp={event => { const start = tap.current; tap.current = null; if (isShortTap(start, event.clientX, event.clientY, performance.now())) toggle(); }}
      onKeyDown={event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); toggle(); } }}>
      {paused && active && !failed && <span className="pointer-events-none absolute top-1/2 left-1/2 flex h-[72px] w-[72px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm"><PlayIcon size={34} color="#fff" /></span>}
    </div>
    <button type="button" aria-label={t(muted ? 'shorts.unmute' : 'shorts.mute')} onClick={() => {
      const video = ref.current;
      if (video) {
        video.muted = !muted;
        if (active && video.paused && !userPaused.current) void video.play().catch(() => {});
      }
      onMutedChange(!muted);
    }} className="absolute top-[calc(var(--tg-chrome,0px)+var(--tg-safe-pad,env(safe-area-inset-top,0px))+16px)] right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z" />{muted ? <path d="m16 9 5 6m0-6-5 6" /> : <><path d="M15 8a6 6 0 0 1 0 8" /><path d="M18 5a10 10 0 0 1 0 14" /></>}</svg>
    </button>
    {failed && <p role="alert" className="pointer-events-none absolute inset-x-4 top-1/2 z-20 rounded-xl bg-black/80 p-4 text-center text-sm">{t('shorts.playError')}</p>}
    <div className="shorts-modal-details pointer-events-none absolute inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom,0px))] z-20 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pt-12 pb-2 md:bottom-12">
      <div className="pointer-events-auto"><ShortMovieInfo item={item} /></div>
      {item.description && <div className="shorts-modal-description-row pointer-events-auto mt-3">
        <button type="button" aria-expanded={expanded} aria-label={t(expanded ? 'shorts.collapseDescription' : 'shorts.expandDescription')}
          disabled={descriptionHeight > 0 && descriptionHeight <= 40}
          data-shorts-scroll={expanded ? '' : undefined}
          style={{ height: expanded ? `min(${descriptionHeight || 40}px, 50vh)` : Math.min(descriptionHeight || 40, 40) }}
          onClick={event => { if (expanded) event.currentTarget.scrollTop = 0; setExpanded(value => !value); }}
          className={`shorts-modal-description relative block w-full text-left text-sm leading-5 text-white/90 transition-[height] duration-300 ease-in-out motion-reduce:transition-none disabled:cursor-default ${expanded ? 'overflow-y-auto overscroll-contain' : 'overflow-hidden'}`}>
          <span ref={descriptionRef} className="block whitespace-pre-line">{item.description}</span>
          {!expanded && descriptionHeight > 40 && <span aria-hidden="true" className="absolute top-5 right-0 bg-gradient-to-r from-transparent via-black/85 to-black/85 pl-6 font-semibold text-white">{t('shorts.more')}</span>}
        </button>
      </div>}
      <ShortProgress videoRef={ref} active={active} />
    </div>
  </>;
}
