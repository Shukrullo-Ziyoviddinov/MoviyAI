'use client';
import { useEffect, useRef, useState } from 'react';
import { refreshShort, type ShortVideo } from '@/api/shorts';
import { MovieCardSkeleton } from '@/components/home/MovieCard';

/** Refresh expired signed covers once; keep the linked movie poster as a fallback. */
export function ShortThumbnail({ item, className = '' }: { item: ShortVideo; className?: string }) {
  const [url, setUrl] = useState(item.thumbnailUrl || item.movie?.homeImgPoster || '');
  const [loaded, setLoaded] = useState(false), refreshed = useRef(false);
  const boundary = useRef<HTMLSpanElement>(null), [visible, setVisible] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      const frame = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '160px' });
    if (boundary.current) observer.observe(boundary.current);
    return () => observer.disconnect();
  }, []);
  async function recover() {
    const poster = item.movie?.homeImgPoster || '';
    if (refreshed.current) { if (poster && url !== poster) setUrl(poster); else setLoaded(true); return; }
    refreshed.current = true;
    try { const next = await refreshShort(item.id, AbortSignal.timeout(10000)); setUrl(next.thumbnailUrl && next.thumbnailUrl !== url ? next.thumbnailUrl : poster); }
    catch { setUrl(poster); }
    // The replacement still needs its own image load event before hiding the skeleton.
  }
  return <>
    <span ref={boundary} aria-hidden="true" className="pointer-events-none absolute inset-0" />
    {!loaded && url && <div aria-hidden="true" className="absolute inset-0"><MovieCardSkeleton grid posterOnly posterClassName="h-full" /></div>}
    {visible && url && <img ref={node => { if (node?.complete && node.naturalWidth > 0) setLoaded(true); }} src={url} alt={item.title} loading="lazy" draggable={false} onLoad={() => setLoaded(true)} onError={() => void recover()} className={className} />}
  </>;
}
