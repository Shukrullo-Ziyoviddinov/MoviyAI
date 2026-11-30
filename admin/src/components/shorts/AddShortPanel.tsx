'use client';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { GlobalModal } from '@/components/GlobalModal';
import type { Movie } from '@/lib/movies';
import { reserveShortUpload, putShortVideo, finishShortUpload, getShortUploadStatus, type ShortUploadStatus } from '@/lib/shorts';
import { ShortMoviePicker } from './ShortMoviePicker';

const field = 'w-full rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] px-3 py-2 text-sm text-[#F3F4F6] outline-none';
export function AddShortPanel() {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)} className="flex items-center gap-3 rounded-xl border border-[rgba(40,70,130,0.35)] bg-[#070A12] px-4 py-3 text-sm font-medium text-[#F3F4F6]"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E4FD6] text-lg">+</span>Shorts qo‘shish</button>{open && <AddShortForm onClose={() => setOpen(false)} />}</>;
}
function AddShortForm({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const [title, setTitle] = useState(''), [description, setDescription] = useState('');
  const [movie, setMovie] = useState<Movie | null>(null), [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState(0);
  const [preview, setPreview] = useState(''), [error, setError] = useState(''), [phase, setPhase] = useState('');
  const [busy, setBusy] = useState(false), [reserved, setReserved] = useState(false), [status, setStatus] = useState<ShortUploadStatus | null>(null);
  const lock = useRef(false), upload = useRef<{ id: string; url: string; uploaded: boolean } | null>(null);
  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview); };
  }, [preview]);
  useEffect(() => {
    if (!status || ['completed', 'duplicate', 'failed'].includes(status.status)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => { void getShortUploadStatus(status.id, controller.signal).then(setStatus).catch(() => {
      if (!controller.signal.aborted) setStatus({ ...status });
    }); }, 5000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [status]);
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (lock.current || !file || !movie || !title.trim() || status) return;
    lock.current = true; setBusy(true); setError('');
    try {
      if (!upload.current) {
        setPhase('Yuklash tayyorlanmoqda…');
        upload.current = { ...await reserveShortUpload({ title: title.trim(), description: description.trim(), movieId: movie.id, size: file.size, type: file.type, duration }), uploaded: false };
        setReserved(true);
      }
      if (!upload.current.uploaded) { setPhase('Video R2 ga yuklanmoqda…'); await putShortVideo(upload.current.url, file); upload.current.uploaded = true; }
      setPhase('Shorts saqlanmoqda…');
      setStatus(await finishShortUpload(upload.current.id));
    } catch (cause) {
      if (!upload.current?.uploaded) { upload.current = null; setReserved(false); }
      setError(cause instanceof Error ? cause.message : 'Yuklab bo‘lmadi. Qayta urining.');
    }
    finally { lock.current = false; setBusy(false); setPhase(''); }
  }
  const frozen = busy || reserved;
  const message = !status ? '' : status.status === 'completed' ? 'Shorts qo‘shildi.' : status.status === 'failed' ? 'Yuklash yakunlanmadi. Videoni qayta yuklang.' : 'Shorts saqlanmoqda…';
  return <GlobalModal open wide title="Shorts qo‘shish" onClose={() => { if (!lock.current) onClose(); }} footer={<div className="flex justify-end gap-3"><button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-white/15 px-4 py-2 text-sm text-white">Yopish</button>{!status && <button type="submit" form={formId} disabled={busy || !file || !movie || !title.trim()} className="rounded-lg bg-[#1E4FD6] px-5 py-2 text-sm text-white disabled:opacity-50">{busy ? 'Yuklanmoqda…' : 'Qo‘shish'}</button>}</div>}>
    <form id={formId} onSubmit={event => void save(event)} className="space-y-4">
      <p className="text-sm text-[#9CA3AF]">MP4, WebM yoki MOV, ko‘pi bilan 80 MB. Qo‘lda qo‘shishda kadrlar va takroriy videolar tekshirilmaydi.</p>
      <label className="flex flex-col gap-2 text-sm text-white">Video<input type="file" accept="video/mp4,video/webm,video/quicktime" disabled={busy || !!status} className={field} onChange={event => {
        const next = event.target.files?.[0] ?? null; upload.current = null; setReserved(false); setError(''); setPreview(''); setDuration(0);
        if (next && (!['video/mp4', 'video/webm', 'video/quicktime'].includes(next.type) || !next.size || next.size > 80 * 1024 * 1024)) { setFile(null); setError('MP4, WebM yoki MOV tanlang. Hajmi 80 MB dan oshmasin.'); return; }
        setFile(next); if (next) setPreview(URL.createObjectURL(next));
      }} /></label>
      {preview && <video src={preview} controls playsInline preload="metadata" className="max-h-64 w-full rounded-lg bg-black" onLoadedMetadata={event => {
        const value = event.currentTarget.duration;
        setDuration(Number.isFinite(value) && value > 0 ? value : 0);
      }} />}
      <label className="flex flex-col gap-1 text-sm text-white">Shorts nomi<input value={title} required maxLength={200} disabled={frozen} onChange={event => setTitle(event.target.value)} className={field} /></label>
      <label className="flex flex-col gap-1 text-sm text-white">Tavsif<textarea value={description} maxLength={10000} rows={4} disabled={frozen} onChange={event => setDescription(event.target.value)} className={field} /></label>
      <ShortMoviePicker movie={movie} onSelect={setMovie} disabled={frozen} />
      {phase && <p role="status" className="text-sm text-blue-300">{phase}</p>}
      {message && <p role="status" className="text-sm text-[#D1D5DB]">{message} <Link href="/shorts" className="text-blue-400 underline">Shorts sahifasi</Link></p>}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </form>
  </GlobalModal>;
}
