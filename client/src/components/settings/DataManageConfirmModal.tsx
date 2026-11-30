"use client";
import { useEffect, useId, useRef } from 'react';
import { useTheme } from '@/components/theme/theme-state';
import { useT } from '@/i18n/useT';

export function DataManageConfirmModal({ title, message, busy, error, onCancel, onConfirm }: {
  title: string; message: string; busy: boolean; error?: string; onCancel: () => void; onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null), headingId = useId(), messageId = useId();
  const { colors } = useTheme(), t = useT();
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close(); }, []);
  return <dialog ref={dialog} aria-labelledby={headingId} aria-describedby={messageId} aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}
    onClick={event => {
      if (busy || event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onCancel();
    }}
    className="fixed inset-0 m-auto w-[calc(100%_-_32px)] max-w-[450px] rounded-[24px] border p-6 shadow-2xl backdrop:bg-black/60"
    style={{ backgroundColor: colors.panel, borderColor: colors.borderSoft }}>
    <h2 id={headingId} className="text-[20px] leading-7 font-extrabold" style={{ color: colors.text }}>{title}</h2>
    <p id={messageId} className="mt-2.5 text-[16px] leading-[26px]" style={{ color: colors.textMuted }}>{message}</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
    <div className="mt-5 flex items-center justify-end gap-4">
      <button type="button" autoFocus disabled={busy} onClick={onCancel} className="min-h-[46px] rounded-2xl px-3 text-base font-bold disabled:opacity-50" style={{ color: colors.text }}>{t('common.no')}</button>
      <button type="button" disabled={busy} onClick={onConfirm} className="min-h-[46px] min-w-[62px] rounded-2xl px-5 text-base font-bold disabled:opacity-50" style={{ backgroundColor: colors.accent, color: colors.textOnAccent }}>{t(busy ? 'common.loading' : 'common.yes')}</button>
    </div>
  </dialog>;
}
