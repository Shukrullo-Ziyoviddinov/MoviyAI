'use client';
import { useEffect, useRef, useState } from 'react';
import { fetchShortLike, setShortLike, type ShortLikeState } from '@/api/shorts';
import { useAuth } from '@/components/auth/auth-state';
import { useT } from '@/i18n/useT';
export function ShortLikeButton({ id, initialCount = 0 }: { id: string; initialCount?: number }) {
  const { token, requireAuth } = useAuth(), t = useT();
  const [result, setResult] = useState<{ owner: string | null; data: ShortLikeState; error?: boolean } | null>(null);
  const [pending, setPending] = useState(false), busy = useRef(false), revision = useRef(0);
  const identity = useRef({ alive: true, owner: token });
  const current = result?.owner === token ? result : null;
  const data = current?.data ?? { shortId: id, liked: false, likeCount: initialCount };
  useEffect(() => {
    identity.current = { alive: true, owner: token };
    let alive = true, read: AbortController | null = null;
    const refresh = async () => {
      if (busy.current || read || document.hidden) return;
      const controller = new AbortController(), version = revision.current; read = controller;
      try {
        const next = await fetchShortLike(id, controller.signal);
        if (alive && !busy.current && version === revision.current) setResult({ owner: token, data: next });
      } catch { /* Keep the last known count; a mutation has its own visible error. */ }
      finally { if (read === controller) read = null; }
    };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 30000);
    window.addEventListener('focus', refresh);
    return () => { alive = false; identity.current.alive = false; read?.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [id, token]);
  async function toggle() {
    if (busy.current || !requireAuth()) return;
    busy.current = true; revision.current++; setPending(true);
    const controller = new AbortController();
    const liked = !data.liked;
    setResult({ owner: token, data: { ...data, liked, likeCount: Math.max(0, data.likeCount + (liked ? 1 : -1)) } });
    // Scrolling to another clip must not cancel an already chosen like.
    try { const next = await setShortLike(id, liked, controller.signal); if (identity.current.alive && identity.current.owner === token) setResult({ owner: token, data: next }); }
    catch { if (identity.current.alive && identity.current.owner === token) setResult({ owner: token, data, error: true }); }
    finally { busy.current = false; if (identity.current.alive && identity.current.owner === token) setPending(false); }
  }
  return <div className="absolute top-1/2 right-4 z-20 flex -translate-y-1/2 flex-col items-center gap-1.5 text-white">
    <button type="button" onClick={() => void toggle()} disabled={pending && !!current} aria-label={t(data.liked ? 'shorts.unlike' : 'shorts.like')} aria-pressed={data.liked}
      className="flex h-12 w-12 items-center justify-center rounded-full bg-black/35 transition-transform active:scale-90 disabled:cursor-wait">
      <svg width="30" height="30" viewBox="0 0 24 24" fill={data.liked ? '#F43F5E' : 'none'} stroke={data.liked ? '#F43F5E' : '#fff'} strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M12 20.5 4.8 13.7C.7 9.8 6.4 3.5 10.5 7.5L12 9l1.5-1.5c4.1-4 9.8 2.3 5.7 6.2L12 20.5Z" /></svg>
    </button>
    <span aria-live="polite" className="text-sm font-semibold drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">{data.likeCount.toLocaleString()}</span>
    {current?.error && <p role="alert" className="absolute top-full right-0 mt-2 w-40 rounded-lg bg-black/80 p-2 text-xs">{t('shorts.likeError')}</p>}
  </div>;
}
