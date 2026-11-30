'use client';
import { useEffect, useRef, useState } from 'react';
import { useAdminAuth } from '@/components/auth/AdminAuthProvider';
import { usePageSearch } from '@/components/search/page-search';
import { fetchAdminShorts, type AdminShort } from '@/lib/shorts';
import { ShortMovieCard } from './ShortMovieCard';
import { ShortActions } from './ShortActions';
import { ShortVideoPreview } from './ShortVideoPreview';
export function ShortsManager() {
  const { name } = useAdminAuth(), { query } = usePageSearch();
  if (!name) return <p className="p-6 text-sm text-[#6B7280]">Shorts boshqaruvi uchun admin hisobiga kiring.</p>;
  return <ShortsList key={`${name}:${query.trim()}`} query={query.trim()} />;
}
function ShortsList({ query }: { query: string }) {
  const [items, setItems] = useState<AdminShort[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [cursor, setCursor] = useState<string | null>(null), [hasMore, setHasMore] = useState(false);
  const busy = useRef(false), controller = useRef<AbortController | null>(null), removed = useRef(new Set<string>());
  useEffect(() => {
    const abort = new AbortController(); controller.current = abort;
    const timer = setTimeout(() => { void fetchAdminShorts(query, null, abort.signal).then(page => {
      if (!abort.signal.aborted) { setItems(page.items); setCursor(page.nextCursor); setHasMore(page.hasMore); }
    }).catch(error => { if (!abort.signal.aborted) setError(error instanceof Error ? error.message : 'Shorts yuklanmadi.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); }); }, 300);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query]);
  async function more() {
    if (busy.current || !controller.current || controller.current.signal.aborted) return;
    busy.current = true; setLoading(true); setError('');
    const signal = controller.current.signal;
    try {
      const page = await fetchAdminShorts(query, cursor, signal);
      if (!signal.aborted) { setItems(old => [...old, ...page.items.filter(item => !removed.current.has(item.id) && !old.some(row => row.id === item.id))]); setCursor(page.nextCursor); setHasMore(page.hasMore); }
    } catch (error) { if (!signal.aborted) setError(error instanceof Error ? error.message : 'Shorts yuklanmadi.'); }
    finally { busy.current = false; if (!signal.aborted) setLoading(false); }
  }
  return <div>
    <ul className="grid gap-4 p-6 [grid-template-columns:repeat(auto-fill,minmax(min(100%,36rem),1fr))]">
      {items.map(short => <li key={short.id} className="@container min-w-0"><article className="flex h-full flex-col gap-4 rounded-xl border border-[rgba(40,70,130,0.35)] bg-[#070A12] p-3 @[32rem]:flex-row">
        <ShortVideoPreview key={short.videoUrl} short={short} />
        <div className="flex min-w-0 flex-1 flex-col gap-3"><h2 className="break-words text-base font-semibold text-[#F3F4F6]">{short.title}</h2><p className="line-clamp-5 whitespace-pre-wrap break-words text-sm leading-6 text-[#6B7280]">{short.description || 'Tavsif kiritilmagan'}</p>
          <ShortMovieCard movie={short.movie} movieId={short.movieId} />
          <div className="mt-auto flex items-center gap-3 pt-2"><span className="text-xs text-[#6B7280]">{Math.round(short.duration)} soniya</span><ShortActions short={short} onSaved={next => setItems(old => old.map(row => row.id === next.id ? next : row))} onDeleted={id => { removed.current.add(id); setItems(old => old.filter(row => row.id !== id)); }} /></div>
        </div>
      </article></li>)}
      {loading && Array.from({ length: 4 }, (_, i) => <li key={`skeleton-${i}`} className="flex animate-pulse gap-4 rounded-xl border border-[rgba(40,70,130,0.35)] bg-[#070A12] p-3"><div className="aspect-[9/16] w-40 shrink-0 rounded-lg bg-[#101624]" /><div className="flex flex-1 flex-col gap-3"><div className="h-5 w-2/3 rounded bg-[#101624]" /><div className="h-16 rounded bg-[#101624]" /><div className="h-24 rounded bg-[#101624]" /></div></li>)}
    </ul>
    {!loading && !hasMore && !items.length && !error && <p className="px-6 pb-6 text-sm text-[#6B7280]">{query ? 'Qidiruv bo‘yicha Shorts topilmadi' : 'Shorts videolar topilmadi'}</p>}
    {error && <p role="alert" className="px-6 text-sm text-red-400">{error}</p>}
    {(hasMore || error) && <button type="button" disabled={loading} onClick={() => void more()} className="mx-auto mb-6 block rounded-lg bg-[#1E4FD6] px-5 py-2 text-sm text-white disabled:opacity-50">{loading ? 'Yuklanmoqda…' : error ? 'Qayta urinish' : 'Yana yuklash'}</button>}
  </div>;
}
