'use client';
import { useRef, useState } from 'react';
import { MiniModal } from '@/components/MiniModal';
import { deleteAdminShort, type AdminShort } from '@/lib/shorts';
import { EditShortModal } from './EditShortModal';
export function ShortActions({ short, onSaved, onDeleted }: { short: AdminShort; onSaved: (short: AdminShort) => void; onDeleted: (id: string) => void }) {
  const [edit, setEdit] = useState(false), [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), lock = useRef(false);
  async function remove() {
    if (lock.current) return; lock.current = true; setBusy(true); setError('');
    try { await deleteAdminShort(short.id); setConfirm(false); onDeleted(short.id); }
    catch (error) { setError(error instanceof Error ? error.message : 'O‘chirib bo‘lmadi.'); }
    finally { lock.current = false; setBusy(false); }
  }
  return <>
    <div className="ml-auto flex shrink-0 items-center gap-2">
      <button type="button" aria-label="Shorts’ni tahrirlash" onClick={() => setEdit(true)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#16A34A] text-white"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m4 16 10-10 4 4L8 20H4v-4Zm9-9 4 4" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg></button>
      <button type="button" aria-label="Shorts’ni o‘chirish" disabled={busy} onClick={() => { setError(''); setConfirm(true); }} className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#DC2626] text-white"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
    </div>
    <MiniModal open={confirm} busy={busy} error={error} message={`Chindan ham “${short.title}” Shorts’ini o‘chirmoqchimisiz?`} onClose={() => { if (!lock.current) setConfirm(false); }} onConfirm={() => void remove()} />
    {edit && <EditShortModal short={short} onSaved={onSaved} onClose={() => setEdit(false)} />}
  </>;
}
