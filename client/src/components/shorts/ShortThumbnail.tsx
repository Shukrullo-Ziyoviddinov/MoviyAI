'use client';
import { useRef, useState } from 'react';
import { refreshShort, type ShortVideo } from '@/api/shorts';

/** Refresh expired signed covers once; keep the linked movie poster as a fallback. */
export function ShortThumbnail({ item, className = '' }: { item: ShortVideo; className?: string }) {
  const [url, setUrl] = useState(item.thumbnailUrl || item.movie?.homeImgPoster || '');
  const [loaded, setLoaded] = useState(false), refreshed = useRef(false);
  async function recover() {
    const poster = item.movie?.homeImgPoster || '';
    if (refreshed.current) { if (poster && url !== poster) setUrl(poster); else setLoaded(true); return; }
    refreshed.current = true;
    try { const next = await refreshShort(item.id, AbortSignal.timeout(10000)); setUrl(next.thumbnailUrl && next.thumbnailUrl !== url ? next.thumbnailUrl : poster); }
    catch { setUrl(poster); }
    finally { setLoaded(true); }
  }
  return <>
    {!loaded && <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-white/10" />}
    {url && <img src={url} alt={item.title} loading="lazy" draggable={false} onLoad={() => setLoaded(true)} onError={() => void recover()} className={className} />}
  </>;
}
