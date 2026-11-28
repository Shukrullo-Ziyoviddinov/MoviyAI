"use client";
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useChat } from '@/components/chat/chat-state';
import { useAuth } from '@/components/auth/auth-state';
import { useTheme } from '@/components/theme/theme-state';
import { useT } from '@/i18n/useT';
import { SettingsHeader } from './SettingsHeader';
import { DeleteConversationModal } from './DeleteConversationModal';

export function SavedConversationsPage() {
  const chat = useChat(), { profile, openAuthModal } = useAuth(), { colors } = useTheme(), t = useT(), router = useRouter();
  const [selected, setSelected] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null), held = useRef(false), start = useRef({ x: 0, y: 0 });
  function clearHold() { if (timer.current) clearTimeout(timer.current); timer.current = null; }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const rows = profile && chat.initialized ? chat.conversations : [], target = rows.find(row => row.id === selected);
  const blocked = chat.sending || chat.loading || !!chat.deletingId || !!chat.pinningId;
  function ask(id: string) { setFailed(false); setSelected(id); }
  async function remove() { if (!target || blocked) return; const ok = await chat.deleteConversation(target.id); if (ok) setSelected(null); else setFailed(true); }
  return <div className="no-scrollbar h-full overflow-y-auto pb-8" style={{ backgroundColor: colors.bg, paddingTop: 'calc(var(--tg-chrome, 0px) + var(--tg-safe-pad, max(10px, env(safe-area-inset-top))))' }}>
    <SettingsHeader title={t('settings.savedChats')} />
    <div className="mt-5 space-y-2 px-4">
      {!profile ? <button onClick={openAuthModal} style={{ color: colors.accent }}>{t('auth.loginRequired')}</button> : chat.listLoading ? <p role="status" style={{ color: colors.textMuted }}>{t('common.loading')}</p> : rows.length ? rows.map(row => <div key={row.id} className="flex items-center gap-3 rounded-2xl border px-4 py-2" style={{ backgroundColor: colors.panel, borderColor: colors.borderSoft }}>
        <button type="button" disabled={blocked} className="min-w-0 flex-1 touch-pan-y select-none break-words py-3 text-left font-medium disabled:opacity-50" style={{ color: colors.text }}
          onPointerDown={event => { held.current = false; clearHold(); if (window.matchMedia('(min-width: 768px)').matches || event.button !== 0) return; start.current = { x: event.clientX, y: event.clientY }; timer.current = setTimeout(() => { held.current = true; ask(row.id); }, 500); }}
          onPointerMove={event => { if (Math.abs(event.clientX - start.current.x) > 10 || Math.abs(event.clientY - start.current.y) > 10) clearHold(); }}
          onPointerUp={clearHold} onPointerCancel={clearHold} onPointerLeave={clearHold}
          onContextMenu={event => { if (window.matchMedia('(max-width: 767px)').matches) event.preventDefault(); }}
          onClick={() => { if (held.current) { held.current = false; return; } void chat.openChat(row.id).then(ok => { if (ok) router.push('/'); }); }}>{row.title || t('menu.newChat')}</button>
        <button type="button" aria-label={t('savedConversations.delete')} disabled={blocked} onClick={() => ask(row.id)} className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white disabled:opacity-50 md:flex"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" /></svg></button>
      </div>) : <p style={{ color: colors.textMuted }}>{t('savedConversations.empty')}</p>}
    </div>
    {target && <DeleteConversationModal key={target.id} title={target.title || t('menu.newChat')} busy={blocked} error={failed} onCancel={() => setSelected(null)} onConfirm={() => void remove()} />}
  </div>;
}
