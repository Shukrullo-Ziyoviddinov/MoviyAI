'use client';
import Link from 'next/link';
import type { ShortVideo } from '@/api/shorts';
import { moviePosterUrl } from '@/api/wishlist';
import { useLanguage } from '@/components/language/language-state';
import { displayMovieTitle, displayMovieRating } from '@/utils/movieDisplay';
import { useT } from '@/i18n/useT';
export function ShortMovieInfo({ item }: { item: ShortVideo }) {
  const { language } = useLanguage(), t = useT(), movie = item.movie;
  const title = movie ? displayMovieTitle(movie, language) : item.title;
  const poster = moviePosterUrl(movie?.homeImgPoster) || item.thumbnailUrl;
  const genres = movie?.genre?.[language === 'ru' ? 'ru' : 'uz'] ?? [];
  const rating = displayMovieRating(movie ?? {});
  return <div data-shorts-swipe className="flex min-w-0 items-center gap-3" style={{ touchAction: 'none', userSelect: 'none' }}>
    <Link href={`/movie/${item.movieId}`} className="flex min-w-0 flex-1 items-center gap-2.5">
      {poster && <img src={poster} alt="" draggable={false} className="h-[62px] w-[43px] shrink-0 rounded-md object-cover" />}
      <div className="min-w-0">
        <p className="line-clamp-2 text-sm leading-5 font-semibold text-white md:text-base">{title}</p>
        <div className="mt-1 flex min-w-0 items-center gap-2 text-[11px] leading-4 text-white/70">
          {genres.length > 0 && <span className="min-w-0 truncate">{genres.join(' · ')}</span>}
          {rating.value != null && <span className="inline-flex shrink-0 items-center gap-1.5 text-white"><img src={rating.label === 'IMDb' ? '/images/imdbnew.png' : '/images/kinopoisk.jpg'} alt={rating.label} className="h-3.5 w-auto max-w-7 rounded-[2px] object-contain" /><span className="font-semibold">{rating.value.toFixed(1)}</span></span>}
        </div>
      </div>
    </Link>
    <Link href={`/movie/${item.movieId}`} className="shrink-0 rounded-full bg-[#1E4FD6] px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#2b60ea]">{t('movie.watch')}</Link>
  </div>;
}
