'use client';
import { useEffect, useRef, useState } from 'react';
import { refreshShort, type ShortVideo } from '@/api/shorts';
import { PlayIcon } from '@/components/icons';
import { useT } from '@/i18n/useT';
import { useTelegramChrome } from '@/components/telegram/TelegramFullscreen';
import { ShortMovieInfo } from './ShortMovieInfo';
import { ShortProgress } from './ShortProgress';
import { isShortTap, toggleShort, type ClipPosition, type TapStart } from './shorts-playback';
import { fitShortDescription } from './shorts-description';
import { ShortsLoader } from './ShortsLoader';
import { ShortSoundButton } from './ShortSoundButton';
import { ShortLikeButton } from './ShortLikeButton';
import { ShortWishlistButton } from './ShortWishlistButton';
import { ShortShareButton } from './ShortShareButton';

export function ShortClip({ item, active, memory, muted, onMutedChange }: { item: ShortVideo; active: boolean; memory: Map<string, ClipPosition>; muted: boolean; onMutedChange: (muted: boolean) => void }) {
  const ref = useRef<HTMLVideoElement>(null), tap = useRef<TapStart | null>(null);
  const [source, setSource] = useState(item.videoUrl), [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(true), [expanded, setExpanded] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const descriptionRef = useRef<HTMLSpanElement>(null), [descriptionHeight, setDescriptionHeight] = useState(0);
  const [collapsedText, setCollapsedText] = useState('');
  const refreshed = useRef(false), userPaused = useRef(false), t = useT();
  const { active: telegram } = useTelegramChrome();
  const more = t('shorts.more');
  useEffect(() => {
    const video = ref.current;
    if (!video || !active) return;
    let alive = true, recovering = false, lastProgress = Date.now(), previousTime = video.currentTime;
    const controller = new AbortController();
    const recover = () => {
      if (recovering || !alive) return;
      if (refreshed.current) { setFailed(true); setBuffering(false); return; }
      refreshed.current = true; recovering = true; setBuffering(true);
      void refreshShort(item.id, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])).then(next => {
        if (!alive) return;
        recovering = false;
        lastProgress = Date.now();
        if (next.videoUrl === source) video.load();
        else setSource(next.videoUrl);
      }).catch(() => { if (alive) { setFailed(true); setBuffering(false); } }).finally(() => { recovering = false; });
    };
    const timer = window.setInterval(() => {
      if (document.hidden || userPaused.current || video.readyState >= 3) { lastProgress = Date.now(); return; }
      if (video.currentTime !== previousTime) { previousTime = video.currentTime; lastProgress = Date.now(); }
      if (Date.now() - lastProgress >= 15000) recover();
    }, 3000);
    video.addEventListener('error', recover);
    // A prefetched video may already have failed before it becomes active.
    if (video.error) recover();
    return () => { alive = false; if (recovering) refreshed.current = false; controller.abort(); window.clearInterval(timer); video.removeEventListener('error', recover); };
  }, [active, item.id, source]);
  useEffect(() => {
    const text = descriptionRef.current;
    if (!text) return;
    const measure = () => {
      setDescriptionHeight(text.scrollHeight);
      if (text.scrollHeight <= 40) { setCollapsedText(item.description); return; }
      const probe = text.cloneNode(false) as HTMLSpanElement;
      const suffix = document.createElement('span');
      suffix.className = 'font-semibold'; suffix.textContent = more;
      text.parentElement?.appendChild(probe);
      try {
        setCollapsedText(fitShortDescription(item.description, prefix => {
          probe.replaceChildren(document.createTextNode(`${prefix} `), suffix);
          return probe.scrollHeight <= 40;
        }));
      } finally { probe.remove(); }
    };
    const frame = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [item.description, more]);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const saved = memory.get(item.id);
    userPaused.current = saved?.paused ?? false;
    const frame = requestAnimationFrame(() => setBuffering(active && !userPaused.current && video.readyState < 3));
    const restore = () => {
      if (saved && Number.isFinite(video.duration) && saved.time < video.duration) video.currentTime = saved.time;
      if (active && !userPaused.current && !document.hidden) void video.play().catch(() => setBuffering(false));
    };
    if (video.readyState >= 1) restore();
    else video.addEventListener('loadedmetadata', restore, { once: true });
    if (!active) video.pause();
    return () => {
      memory.set(item.id, { time: video.currentTime || 0, paused: userPaused.current });
      cancelAnimationFrame(frame);
      video.pause(); video.removeEventListener('loadedmetadata', restore);
    };
  }, [item.id, memory, active, source]);
  useEffect(() => {
    const video = ref.current;
    const visibility = () => { if (document.hidden) video?.pause(); else if (active && !userPaused.current) void video?.play().catch(() => setBuffering(false)); };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [active]);
  function toggle() {
    const video = ref.current;
    if (!active || !video || failed) return;
    userPaused.current = !video.paused;
    memory.set(item.id, { time: video.currentTime || 0, paused: userPaused.current });
    void toggleShort(video).catch(() => { userPaused.current = true; setPaused(true); setBuffering(false); });
  }
  return <>
    <video ref={ref} src={source} poster={item.thumbnailUrl} muted={muted} playsInline loop preload={active ? 'auto' : 'none'} className="h-full w-full object-contain object-center"
      onLoadStart={() => setBuffering(true)}
      onLoadedData={() => setBuffering(false)} onCanPlay={event => {
        setBuffering(false);
        // load() on an unchanged signed URL resets playback without re-running effects.
        // Resume here too, rather than leaving a successfully reloaded clip paused/black.
        if (active && !userPaused.current && event.currentTarget.paused && !document.hidden) void event.currentTarget.play().catch(() => setPaused(true));
      }}
      onWaiting={() => { if (!userPaused.current) setBuffering(true); }}
      onStalled={event => { if (!event.currentTarget.paused && event.currentTarget.readyState < 3) setBuffering(true); }}
      onSeeking={event => { if (!userPaused.current && event.currentTarget.readyState < 3) setBuffering(true); }}
      onSeeked={event => { if (event.currentTarget.readyState >= 3) setBuffering(false); }}
      onPlaying={() => { setFailed(false); setPaused(false); setBuffering(false); }}
      onPlay={() => setPaused(false)} onPause={() => { setPaused(true); setBuffering(false); }}
      />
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
      {paused && active && !failed && !buffering && <span className="pointer-events-none absolute top-1/2 left-1/2 flex h-[72px] w-[72px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm"><PlayIcon size={34} color="#fff" /></span>}
    </div>
    {active && buffering && !failed && <ShortsLoader />}
    {active && <div className="absolute top-1/2 right-4 z-20 flex -translate-y-6 flex-col items-center gap-3">
      <ShortLikeButton key={item.id} id={item.id} initialCount={item.likeCount ?? 0} />
      <ShortWishlistButton key={item.movieId} movieId={item.movieId} />
      <ShortShareButton key={`share-${item.id}`} id={item.id} title={item.title} />
    </div>}
    <ShortSoundButton muted={muted} onClick={() => {
      const video = ref.current;
      if (video) {
        video.muted = !muted;
        if (active && video.paused && !userPaused.current) void video.play().catch(() => setBuffering(false));
      }
      onMutedChange(!muted);
    }} className="absolute top-[calc(var(--tg-chrome,0px)+var(--tg-safe-pad,env(safe-area-inset-top,0px))+16px)] right-4 z-20 flex h-10 w-10 md:hidden" />
    {failed && active && <div role="alert" className="absolute inset-x-4 top-1/2 z-20 rounded-xl bg-black/80 p-4 text-center text-sm"><p>{t('shorts.playError')}</p><button type="button" className="mt-3 rounded-lg bg-white/15 px-4 py-2" onClick={() => {
      refreshed.current = false; userPaused.current = false; setFailed(false); setBuffering(true); ref.current?.load();
    }}>{t('listing.retry')}</button></div>}
    <div className={`shorts-modal-details pointer-events-none absolute inset-x-0 z-20 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pt-12 pb-2 ${telegram ? 'bottom-[calc(64px+env(safe-area-inset-bottom,0px))] md:bottom-12' : 'bottom-[env(safe-area-inset-bottom,0px)] md:bottom-2'}`}>
      <div className="pointer-events-auto"><ShortMovieInfo item={item} /></div>
      {item.description && <div className="shorts-modal-description-row pointer-events-auto mt-3">
        <button type="button" aria-expanded={expanded} aria-label={t(expanded ? 'shorts.collapseDescription' : 'shorts.expandDescription')}
          disabled={descriptionHeight > 0 && descriptionHeight <= 40}
          data-shorts-scroll={expanded ? '' : undefined}
          style={{ height: expanded ? `min(${descriptionHeight || 40}px, 50vh)` : Math.min(descriptionHeight || 40, 40) }}
          onClick={event => { if (expanded) event.currentTarget.scrollTop = 0; setExpanded(value => !value); }}
          className={`shorts-modal-description relative block w-full text-left text-sm leading-5 text-white/90 transition-[height] duration-300 ease-in-out motion-reduce:transition-none disabled:cursor-default ${expanded ? 'overflow-y-auto overscroll-contain' : 'overflow-hidden'}`}>
          <span ref={descriptionRef} aria-hidden="true" className="pointer-events-none invisible absolute inset-x-0 top-0 block whitespace-pre-line">{item.description}</span>
          <span className="block whitespace-pre-line">{expanded ? item.description : collapsedText || item.description}{!expanded && descriptionHeight > 40 && <> <span className="font-semibold text-white">{more}</span></>}</span>
        </button>
      </div>}
      <ShortProgress videoRef={ref} active={active} />
    </div>
  </>;
}
