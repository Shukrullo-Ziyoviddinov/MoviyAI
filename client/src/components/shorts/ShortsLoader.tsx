'use client';
import { useT } from '@/i18n/useT';
export function ShortsLoader() {
  const t = useT();
  return <div role="status" aria-label={t('common.loading')} className="pointer-events-none absolute top-1/2 left-1/2 z-20 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 p-4">
    {[0, 1, 2].map(dot => <span key={dot} aria-hidden="true" className="shorts-buffer-dot h-2.5 w-2.5 rounded-full bg-white/90 shadow-[0_1px_5px_rgba(0,0,0,0.7)]" style={{ animationDelay: `${dot * 140}ms` }} />)}
  </div>;
}
