'use client';
import { useT } from '@/i18n/useT';
export function ShortSoundButton({ muted, onClick, className }: { muted: boolean; onClick: () => void; className: string }) {
  const t = useT();
  return <button type="button" aria-label={t(muted ? 'shorts.unmute' : 'shorts.mute')} onClick={onClick} className={`items-center justify-center rounded-full bg-black/45 text-white ${className}`}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z" />{muted ? <path d="m16 9 5 6m0-6-5 6" /> : <><path d="M15 8a6 6 0 0 1 0 8" /><path d="M18 5a10 10 0 0 1 0 14" /></>}</svg>
  </button>;
}
