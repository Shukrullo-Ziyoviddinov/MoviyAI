'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { contentLaunchPath } from '@/utils/content-share';
export function TelegramContentLink() {
  const router = useRouter(), consumed = useRef(false);
  useEffect(() => {
    const open = () => {
      if (consumed.current) return;
      const path = contentLaunchPath(window.Telegram?.WebApp?.initData || '', window.location.search);
      if (!path) return;
      consumed.current = true;
      if (!['/', '/home', '/shorts', path].includes(window.location.pathname)) return;
      if (window.location.pathname !== path) router.replace(path);
    };
    open();
    const timer = window.setInterval(open, 500);
    const timeout = window.setTimeout(() => window.clearInterval(timer), 15000);
    return () => { window.clearInterval(timer); window.clearTimeout(timeout); };
  }, [router]);
  return null;
}
