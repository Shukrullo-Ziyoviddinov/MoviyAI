'use client';
import { useEffect, useState, type RefObject } from 'react';
import { useT } from '@/i18n/useT';
import { seekShort } from './shorts-playback';
export function ShortProgress({ videoRef, active }: { videoRef: RefObject<HTMLVideoElement | null>; active: boolean }) {
  const [position, setPosition] = useState({ time: 0, duration: 0 }), t = useT();
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    const update = () => {
      const duration = Number.isFinite(video.duration) ? Math.max(0, video.duration) : 0;
      const time = Math.min(duration, Math.max(0, video.currentTime || 0));
      setPosition(previous => previous.time === time && previous.duration === duration ? previous : { time, duration });
    };
    const tick = () => { update(); frame = active && !video.paused ? requestAnimationFrame(tick) : 0; };
    const sync = () => { cancelAnimationFrame(frame); update(); frame = active && !video.paused ? requestAnimationFrame(tick) : 0; };
    const events = ['loadedmetadata', 'durationchange', 'timeupdate', 'seeking', 'seeked', 'play', 'pause', 'emptied'] as const;
    events.forEach(event => video.addEventListener(event, sync));
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); events.forEach(event => video.removeEventListener(event, sync)); };
  }, [videoRef, active]);
  const percent = position.duration ? position.time / position.duration * 100 : 0;
  const seek = (time: number) => { if (videoRef.current) { seekShort(videoRef.current, time); setPosition(previous => ({ ...previous, time: videoRef.current!.currentTime })); } };
  return <div className="shorts-modal-progress-bar pointer-events-auto relative z-30 mt-2 flex h-8 w-full items-center" data-shorts-control style={{ touchAction: 'none' }}>
    <div aria-hidden="true" className="pointer-events-none relative h-1.5 w-full overflow-hidden rounded-full bg-white/35 shadow-[0_1px_4px_rgba(0,0,0,0.8)]"><div className="h-full origin-left rounded-full bg-white" style={{ transform: `scaleX(${percent / 100})` }} /></div>
    <input type="range" min={0} max={position.duration || 1} step="0.01" value={position.time} disabled={!active || !position.duration}
      aria-label={t('shorts.seek')} aria-valuetext={`${Math.floor(position.time)} / ${Math.floor(position.duration)}`}
      className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus-visible:opacity-100" style={{ touchAction: 'none' }}
      onChange={event => seek(Number(event.target.value))}
      onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        seek(event.key === 'Home' ? 0 : event.key === 'End' ? position.duration : position.time + (event.key === 'ArrowRight' ? 5 : -5));
      }} />
  </div>;
}
