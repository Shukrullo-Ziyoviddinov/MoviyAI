'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/api/client';
import { SendIcon } from '@/components/icons';
import { useT } from '@/i18n/useT';
import { shortShareUrl } from '@/utils/shorts-share';

let metadata: Promise<string> | undefined;
function botName() {
  if (!metadata) metadata = apiFetch<{ username?: string }>('/api/telegram/mini-app', { signal: AbortSignal.timeout(7000) }).then(value => {
    if (!value.username || !/^[a-zA-Z0-9_]{5,32}$/.test(value.username)) throw Error('Unavailable');
    return value.username;
  }).catch(error => { metadata = undefined; throw error; });
  return metadata;
}

export function ShortShareButton({ id, title }: { id: string; title: string }) {
  const t = useT();
  const [fallback, setFallback] = useState(''), [copied, setCopied] = useState(false);
  const [bot, setBot] = useState(''), [error, setError] = useState(false);
  useEffect(() => {
    if (!window.Telegram?.WebApp?.initData) return;
    let alive = true;
    void botName().then(name => { if (alive) setBot(name); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  async function share() {
    setError(false); setCopied(false); setFallback('');
    let username = bot;
    if (window.Telegram?.WebApp?.initData && !username) {
      try { username = await botName(); setBot(username); }
      catch { setError(true); return; }
      // Telegram's own share dialog works even when WebView has no Web Share API.
      const url = shortShareUrl(id, window.location.origin, username);
      const app = window.Telegram?.WebApp;
      if (app?.openTelegramLink) {
        try { app.openTelegramLink(`https://t.me/share/url?${new URLSearchParams({ url, text: title || 'MoviyAI Shorts' })}`); return; }
        catch { /* Keep a usable link if this Telegram client cannot open it. */ }
      }
      setFallback(url); return;
    }
    const url = shortShareUrl(id, window.location.origin, username || undefined);
    if (navigator.share) {
      try { await navigator.share({ title: title || 'MoviyAI Shorts', url }); return; }
      catch (reason) { if (reason instanceof Error && reason.name === 'AbortError') return; }
    }
    const app = window.Telegram?.WebApp;
    if (app?.initData && app.openTelegramLink) {
      try { app.openTelegramLink(`https://t.me/share/url?${new URLSearchParams({ url, text: title || 'MoviyAI Shorts' })}`); return; }
      catch { setFallback(url); return; }
    }
    try { await navigator.clipboard.writeText(url); setCopied(true); }
    catch { setFallback(url); }
  }
  return <div className="relative">
    <button type="button" aria-label={t('shorts.shareLabel')} onClick={() => void share()} className="flex items-center justify-center text-white transition-transform active:scale-90"><span className="flex h-[30px] w-[30px] items-center justify-center [&>svg]:scale-[0.8]"><SendIcon size={30} color="#fff" /></span></button>
    {(fallback || copied || error) && <div role="status" className="absolute right-0 top-full z-30 mt-2 w-64 rounded-xl bg-black/90 p-3 text-xs text-white">
      {fallback ? <><input aria-label={t('shorts.shareLabel')} value={fallback} readOnly onFocus={event => event.currentTarget.select()} className="w-full rounded border border-white/30 bg-transparent p-2" /><button type="button" onClick={() => { void navigator.clipboard?.writeText(fallback).then(() => { setFallback(''); setCopied(true); }).catch(() => {}); }} className="mt-2 underline">{t('shorts.shareCopy')}</button></> : copied ? t('shorts.shareCopied') : t('shorts.shareError')}
      <button type="button" aria-label={t('common.close')} onClick={() => { setFallback(''); setCopied(false); setError(false); }} className="float-right px-2 py-1">×</button>
    </div>}
  </div>;
}
