'use client';
import { useEffect, useRef, useState } from 'react';
import { fetchWishlistIds, setWishlistMovie } from '@/api/wishlist';
import { useAuth } from '@/components/auth/auth-state';
import { BookmarkIcon } from '@/components/icons';
import { useWishlistRevision } from '@/hooks/useWishlistRevision';
import { useT } from '@/i18n/useT';
export function ShortWishlistButton({ movieId }: { movieId: number }) {
  const { token, requireAuth } = useAuth(), t = useT(), revision = useWishlistRevision();
  const [result, setResult] = useState<{ owner: string | null; movieId: number; saved: boolean; error?: boolean } | null>(null);
  const [pending, setPending] = useState(false), busy = useRef(false), version = useRef(0), identity = useRef({ alive: true, owner: token });
  const current = result?.owner === token && result.movieId === movieId ? result : null;
  const saved = current?.saved ?? false;
  useEffect(() => {
    identity.current = { alive: true, owner: token };
    return () => { identity.current.alive = false; };
  }, [movieId, token]);
  useEffect(() => {
    let alive = true, read: AbortController | null = null;
    const refresh = () => {
      if (busy.current || read) return;
      const generation = version.current, controller = new AbortController(); read = controller;
      void fetchWishlistIds(controller.signal).then(ids => { if (alive && !busy.current && generation === version.current) setResult({ owner: token, movieId, saved: ids.includes(movieId) }); }).catch(() => {}).finally(() => { if (read === controller) read = null; });
    };
    refresh(); window.addEventListener('focus', refresh);
    return () => { alive = false; read?.abort(); window.removeEventListener('focus', refresh); };
  }, [movieId, token, revision]);
  async function toggle() {
    if (busy.current || !requireAuth()) return;
    busy.current = true; version.current++; setPending(true);
    setResult({ owner: token, movieId, saved: !saved });
    try {
      const next = await setWishlistMovie(movieId, !saved);
      if (identity.current.alive && identity.current.owner === token) setResult({ owner: token, movieId, saved: next.saved });
    } catch { if (identity.current.alive && identity.current.owner === token) setResult({ owner: token, movieId, saved, error: true }); }
    finally { busy.current = false; if (identity.current.alive && identity.current.owner === token) setPending(false); }
  }
  return <div className="relative">
    <button type="button" onClick={() => void toggle()} disabled={pending && !!current} aria-pressed={saved} aria-label={t(saved ? 'shorts.unsaveMovie' : 'movie.save')}
      className="flex h-12 w-12 items-center justify-center rounded-full bg-black/35 transition-transform active:scale-90 disabled:cursor-wait">
      <BookmarkIcon size={29} color={saved ? '#1e4fd6' : '#fff'} filled={saved} />
    </button>
    {current?.error && <p role="alert" className="absolute top-full right-0 mt-2 w-40 rounded-lg bg-black/80 p-2 text-xs text-white">{t('shorts.saveError')}</p>}
  </div>;
}
