import { moviePosterUrl, movieTitle, type Movie } from '@/lib/movies';
export function ShortMovieCard({ movie, movieId }: { movie: Movie | null; movieId: number }) {
  return <div className="flex items-center gap-3 rounded-lg border border-[rgba(40,70,130,0.35)] bg-[#101624] p-2.5">
    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-md bg-[#070A12]">{movie?.homeImgPoster && <img src={moviePosterUrl(movie.homeImgPoster)} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
    <div className="min-w-0"><p className="mb-1 text-xs text-[#6B7280]">Biriktirilgan kino · ID {movieId}</p><p className="break-words text-sm font-semibold text-[#F3F4F6]">{movie ? movieTitle(movie) : 'Kino bazada topilmadi'}</p>{movie?.specs?.year && <p className="mt-1 text-xs text-[#6B7280]">{movie.specs.year}</p>}</div>
  </div>;
}
