'use client';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { apiFetch } from '@/api/client';
import { useT } from '@/i18n/useT';
import { contentShareUrl, type ShareKind } from '@/utils/content-share';

let metadata: Promise<string> | undefined;
function botName() {
  if (!metadata) metadata = apiFetch<{ username?: string }>('/api/telegram/mini-app', { signal: AbortSignal.timeout(7000) }).then(value => {
    if (!value.username || !/^[a-zA-Z0-9_]{5,32}$/.test(value.username)) throw Error('Unavailable');
    return value.username;
  }).catch(error => { metadata = undefined; throw error; });
  return metadata;
}
export function ContentShareButton({ kind, id, title, children, className, style }: {
  kind: ShareKind; id: string | number; title: string; children: ReactNode; className?: string; style?: CSSProperties;
}) {
  const t = useT(), lock = useRef(false);
  const [fallback, setFallback] = useState(''), [copied, setCopied] = useState(false), [error, setError] = useState(false);
  const [bot, setBot] = useState('');
  useEffect(() => {
    if (!window.Telegram?.WebApp?.initData) return;
    let alive = true;
    void botName().then(name => { if (alive) setBot(name); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  async function share() {
    if (lock.current) return;
    lock.current = true; setError(false); setCopied(false); setFallback('');
    try {
      const app = window.Telegram?.WebApp;
      const username = app?.initData ? bot || await botName() : undefined;
      if (username) setBot(username);
      const url = contentShareUrl(kind, id, window.location.origin, username);
      if (app?.initData) {
        if (app.openTelegramLink) {
          try { app.openTelegramLink(`https://t.me/share/url?${new URLSearchParams({ url, text: title || 'MoviyAI' })}`); return; }
          catch { /* Let the user copy a valid deep link on older Telegram clients. */ }
        }
        setFallback(url); return;
      }
      if (navigator.share) {
        try { await navigator.share({ title: title || 'MoviyAI', url }); return; }
        catch (reason) { if (reason instanceof Error && reason.name === 'AbortError') return; }
      }
      try { await navigator.clipboard.writeText(url); setCopied(true); }
      catch { setFallback(url); }
    } catch { setError(true); }
    finally { lock.current = false; }
  }
  return <div className="relative inline-flex">
    <button type="button" aria-label={t('shorts.shareLabel')} onClick={() => void share()} className={className} style={style}>{children}</button>
    {(fallback || copied || error) && <div role="status" className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl bg-black/90 p-3 text-xs text-white">
      {fallback ? <><input aria-label={t('shorts.shareLabel')} value={fallback} readOnly onFocus={event => event.currentTarget.select()} className="w-full rounded border border-white/30 bg-transparent p-2" /><button type="button" onClick={() => { void navigator.clipboard?.writeText(fallback).then(() => { setFallback(''); setCopied(true); }).catch(() => {}); }} className="mt-2 underline">{t('shorts.shareCopy')}</button></> : copied ? t('shorts.shareCopied') : t('shorts.shareError')}
      <button type="button" aria-label={t('common.close')} onClick={() => { setFallback(''); setCopied(false); setError(false); }} className="float-right px-2 py-1">×</button>
    </div>}
  </div>;
}
