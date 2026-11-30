'use client';
import { useId, useRef, useState } from 'react';
import { GlobalModal } from '@/components/GlobalModal';
import { updateAdminShort, type AdminShort } from '@/lib/shorts';
import { type Movie } from '@/lib/movies';
import { ShortMoviePicker } from './ShortMoviePicker';
import { ShortVideoPreview } from './ShortVideoPreview';
const field = 'w-full rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] px-3 py-2 text-sm text-[#F3F4F6] outline-none';
export function EditShortModal({ short, onClose, onSaved }: { short: AdminShort; onClose: () => void; onSaved: (short: AdminShort) => void }) {
  const id = useId(), [title, setTitle] = useState(short.title), [description, setDescription] = useState(short.description);
  const [movie, setMovie] = useState<Movie | null>(short.movie), [saving, setSaving] = useState(false), [error, setError] = useState(''), lock = useRef(false);
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (lock.current || !movie || !title.trim()) return;
    lock.current = true; setSaving(true); setError('');
    try { const next = await updateAdminShort(short.id, { title: title.trim(), description: description.trim(), movieId: movie.id }); onSaved(next); onClose(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Saqlab bo‘lmadi.'); }
    finally { lock.current = false; setSaving(false); }
  }
  return <GlobalModal open title="Shorts’ni tahrirlash" wide onClose={() => { if (!lock.current) onClose(); }} footer={<div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={onClose} className="rounded-lg border border-[rgba(40,70,130,0.35)] px-4 py-2 text-sm text-[#F3F4F6]">Bekor qilish</button><button type="submit" form={id} disabled={saving || !movie || !title.trim()} className="rounded-lg bg-[#1E4FD6] px-5 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? 'Saqlanmoqda…' : 'Saqlash'}</button></div>}>
    <form id={id} onSubmit={event => void save(event)} className="grid gap-5 md:grid-cols-[180px_minmax(0,1fr)]">
      <ShortVideoPreview key={short.videoUrl} short={short} className="w-full max-w-[180px]" />
      <div className="space-y-4">
        <label className="flex flex-col gap-1"><span className="text-sm text-[#6B7280]">Shorts nomi</span><input required maxLength={200} value={title} disabled={saving} onChange={event => setTitle(event.target.value)} className={field} /></label>
        <label className="flex flex-col gap-1"><span className="text-sm text-[#6B7280]">Tavsif</span><textarea rows={5} maxLength={10000} value={description} disabled={saving} onChange={event => setDescription(event.target.value)} className={field} /></label>
        <ShortMoviePicker movie={movie} onSelect={setMovie} disabled={saving} />
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      </div>
    </form>
  </GlobalModal>;
}
