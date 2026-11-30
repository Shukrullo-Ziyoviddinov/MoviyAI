'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { shortLaunchId } from '@/utils/shorts-share';

export function TelegramShortsLink() {
  const router = useRouter(), consumed = useRef(false);
  useEffect(() => {
    const open = () => {
      if (consumed.current) return;
      const id = shortLaunchId(window.Telegram?.WebApp?.initData || '', window.location.search);
      if (!id) return;
      consumed.current = true;
      if (!['/', '/home', '/shorts', `/shorts/${id}`].includes(window.location.pathname)) return;
      if (window.location.pathname !== `/shorts/${id}`) router.replace(`/shorts/${id}`);
    };
    open();
    // Telegram SDK may initialize after the application hydrates.
    const timer = window.setInterval(open, 500);
    const timeout = window.setTimeout(() => window.clearInterval(timer), 15000);
    return () => { window.clearInterval(timer); window.clearTimeout(timeout); };
  }, [router]);
  return null;
}
