'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { moviePosterUrl, movieTitle, type Movie } from '@/lib/movies';
import { searchShortMovies } from '@/lib/shorts';
import { ShortMovieCard } from './ShortMovieCard';
export function ShortMoviePicker({ movie, onSelect, disabled }: { movie: Movie | null; onSelect: (movie: Movie) => void; disabled: boolean }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false), [attempt, setAttempt] = useState(0);
  const root = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null), listId = useId();
  const [result, setResult] = useState<{ query: string; items: Movie[]; error: boolean } | null>(null);
  const text = query.trim();
  useEffect(() => {
    if (!open || disabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => { void searchShortMovies(text, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
      .then(items => { if (!controller.signal.aborted) setResult({ query: text, items, error: false }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ query: text, items: [], error: true }); }); }, text ? 300 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text, open, disabled, attempt]);
  useEffect(() => {
    if (!open || disabled) return;
    search.current?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, disabled]);
  const current = result?.query === text ? result : null;
  return <div ref={root} className="space-y-2" onKeyDown={event => { if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); } }}>
    <label className="flex flex-col gap-1"><span className="text-sm text-[#6B7280]">Biriktiriladigan kino</span><input readOnly role="combobox" aria-expanded={open && !disabled} aria-controls={listId} aria-haspopup="listbox" value={movie ? `${movieTitle(movie)} · ID ${movie.id}` : ''} disabled={disabled}
      onClick={() => { setQuery(''); setOpen(value => !value); }}
      onKeyDown={event => { if (['Enter', ' ', 'ArrowDown'].includes(event.key)) { event.preventDefault(); setQuery(''); setOpen(true); } }}
      placeholder="Kino tanlang" className="w-full cursor-pointer rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] px-3 py-2 text-sm text-[#F3F4F6] outline-none" /></label>
    {open && !disabled && <div className="overflow-hidden rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624]">
      <input ref={search} aria-label="Kinolarni qidirish" value={query} maxLength={120} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); if (event.key === 'ArrowDown') { event.preventDefault(); root.current?.querySelector<HTMLButtonElement>('[role="option"]')?.focus(); } }} placeholder="Kino nomi yoki ID orqali qidiring" className="w-full border-b border-[#1E4FD6] bg-[#152038] px-3 py-2 text-sm text-[#F3F4F6] outline-none placeholder:text-[#6B7280]" />
      <div id={listId} className="scroll-none max-h-56 overflow-y-auto p-1" role="listbox" aria-label="Kino natijalari">
      {!current && <p className="p-2 text-sm text-[#6B7280]">Yuklanmoqda…</p>}
      {current?.error && <div role="alert" className="p-2 text-sm text-red-400">Kinolarni yuklab bo‘lmadi. <button type="button" className="underline" onClick={() => { setResult(null); setAttempt(value => value + 1); }}>Qayta urinish</button></div>}
      {current && !current.error && !current.items.length && <p className="p-2 text-sm text-[#6B7280]">Kino topilmadi</p>}
      {current?.items.map(item => <button key={item.id} type="button" role="option" aria-selected={movie?.id === item.id} onClick={() => { onSelect(item); setQuery(''); setOpen(false); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-[#F3F4F6] hover:bg-white/5 aria-selected:bg-white/5">
        {item.homeImgPoster && <img src={moviePosterUrl(item.homeImgPoster)} alt="" loading="lazy" className="h-12 w-8 shrink-0 rounded object-cover" />}
        <span className="min-w-0"><span className="block truncate">{movieTitle(item)}</span><span className="text-xs text-[#6B7280]">ID {item.id}</span></span>
      </button>)}
      </div>
    </div>}
    {movie && <ShortMovieCard movie={movie} movieId={movie.id} />}
  </div>;
}
