'use client';
import { useEffect, useState } from 'react';
import { movieTitle, type Movie } from '@/lib/movies';
import { searchShortMovies } from '@/lib/shorts';
import { ShortMovieCard } from './ShortMovieCard';
export function ShortMoviePicker({ movie, onSelect, disabled }: { movie: Movie | null; onSelect: (movie: Movie) => void; disabled: boolean }) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ query: string; items: Movie[]; error: boolean } | null>(null);
  const text = query.trim();
  useEffect(() => {
    if (!text) return;
    const controller = new AbortController();
    const timer = setTimeout(() => { void searchShortMovies(text, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
      .then(items => { if (!controller.signal.aborted) setResult({ query: text, items, error: false }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ query: text, items: [], error: true }); }); }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text]);
  const current = result?.query === text ? result : null;
  return <div className="space-y-2">
    <label className="flex flex-col gap-1"><span className="text-sm text-[#6B7280]">Biriktiriladigan kino</span><input value={query} disabled={disabled} maxLength={120} onChange={event => setQuery(event.target.value)} placeholder="Kino nomi yoki ID orqali qidiring" className="w-full rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] px-3 py-2 text-sm text-[#F3F4F6] outline-none" /></label>
    {text && <div className="max-h-56 overflow-y-auto rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] p-2" role="list" aria-label="Kino natijalari">
      {!current && <p className="p-2 text-sm text-[#6B7280]">Yuklanmoqda…</p>}
      {current?.error && <p role="alert" className="p-2 text-sm text-red-400">Kinolarni yuklab bo‘lmadi. Qayta qidiring.</p>}
      {current && !current.error && !current.items.length && <p className="p-2 text-sm text-[#6B7280]">Kino topilmadi</p>}
      {current?.items.map(item => <button key={item.id} type="button" disabled={disabled} onClick={() => { onSelect(item); setQuery(''); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-[#F3F4F6] hover:bg-white/5">{movieTitle(item)} <span className="text-[#6B7280]">· ID {item.id}</span></button>)}
    </div>}
    {movie && <ShortMovieCard movie={movie} movieId={movie.id} />}
  </div>;
}
