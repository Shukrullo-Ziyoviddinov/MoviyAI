'use client';
import { useRef, useState } from 'react';
import { refreshShortPreview, type AdminShort } from '@/lib/shorts';
export function ShortVideoPreview({ short, className = 'w-40' }: { short: AdminShort; className?: string }) {
  const [fresh, setFresh] = useState<Pick<AdminShort, 'videoUrl' | 'thumbnailUrl'> | null>(null), [error, setError] = useState(false), [busy, setBusy] = useState(false), lock = useRef(false);
  const [attempt, setAttempt] = useState(0);
  async function retry() {
    if (lock.current) return; lock.current = true; setBusy(true);
    try { setFresh(await refreshShortPreview(short.id)); setAttempt(value => value + 1); setError(false); }
    catch { setError(true); } finally { lock.current = false; setBusy(false); }
  }
  return <div className={`relative aspect-[9/16] shrink-0 self-start overflow-hidden rounded-lg bg-black ${className}`}>
    <video key={attempt} controls playsInline preload="none" src={fresh?.videoUrl ?? short.videoUrl} poster={fresh?.thumbnailUrl ?? short.thumbnailUrl} onError={() => setError(true)} className="h-full w-full object-contain" />
    {error && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-3 text-center"><p className="text-xs text-white/70">Videoni ochib bo‘lmadi</p><button type="button" disabled={busy} onClick={() => void retry()} className="rounded-lg bg-[#1E4FD6] px-3 py-2 text-xs text-white">{busy ? 'Yuklanmoqda…' : 'Qayta yuklash'}</button></div>}
  </div>;
}
