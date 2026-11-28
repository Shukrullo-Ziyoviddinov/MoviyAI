"use client";
import { useEffect, useRef } from 'react';
import { useTheme } from '@/components/theme/theme-state';
import { useT } from '@/i18n/useT';

export function DeleteConversationModal({ title, message, errorMessage, busy, error, onCancel, onConfirm }: { title: string; message?: string; errorMessage?: string; busy: boolean; error: boolean; onCancel: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), { colors } = useTheme(), t = useT();
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close(); }, []);
  return <dialog ref={dialog} aria-labelledby="delete-chat-title" onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }} onClick={event => { if (event.target === event.currentTarget && !busy) onCancel(); }} className="fixed inset-0 m-auto w-[calc(100%-32px)] max-w-md rounded-3xl border p-6 shadow-2xl backdrop:bg-black/60" style={{ backgroundColor: colors.panel, borderColor: colors.borderSoft, color: colors.text }}>
    <h2 id="delete-chat-title" className="break-words text-lg font-semibold">{message ?? t('savedConversations.confirm', { title })}</h2>
    {error && <p role="alert" className="mt-3 text-sm text-red-400">{errorMessage ?? t('savedConversations.error')}</p>}
    <div className="mt-6 flex gap-3">
      <button type="button" disabled={busy} onClick={onConfirm} className="flex-1 rounded-xl bg-red-600 px-4 py-3 font-semibold text-white disabled:opacity-50">{t(busy ? 'common.loading' : 'savedConversations.yes')}</button>
      <button type="button" autoFocus disabled={busy} onClick={onCancel} className="flex-1 rounded-xl border border-gray-200 bg-white px-4 py-3 font-semibold text-gray-900 disabled:opacity-50">{t('savedConversations.no')}</button>
    </div>
  </dialog>;
}
