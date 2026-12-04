'use client';
import {MoviePoster} from '@/components/movies/MoviePoster';
import {EditMovieButton} from '@/components/movies/EditMovieButton';
import {ShortActions} from '@/components/shorts/ShortActions';
import type {AdminShort} from '@/lib/shorts';
import {ShortMovieCard} from '@/components/shorts/ShortMovieCard';
import {ShortVideoPreview} from '@/components/shorts/ShortVideoPreview';
import {apiBaseUrl,moviePosterUrl,movieTitle,type Movie} from '@/lib/movies';
import {addedTime,type DailyItem} from '@/lib/daily-content';

async function loadMovie(id:number):Promise<Movie>{
 const response=await fetch(`${apiBaseUrl}/api/movies/${id}`,{cache:'no-store',signal:AbortSignal.timeout(20000)});
 const body=await response.json();
 if(!response.ok||!body.ok||body.data?.id!==id)throw Error('Kino yuklanmadi');
 return body.data;
}
export function DailyContentCards({items,loading,onChanged,onDeleted,onShortSaved}:{items:DailyItem[];loading:boolean;onChanged:()=>void;onDeleted:(item:DailyItem)=>void;onShortSaved:(short:AdminShort)=>void}){
 return <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,30rem),1fr))]">
  {items.map(item=><li key={`${item.kind}:${item.id}`} className="min-w-0">
   <article className="flex h-full gap-4 rounded-xl border border-[rgba(40,70,130,0.35)] bg-[#070A12] p-3">
    {item.kind==='movies'?<>
     <div className="h-44 w-28 shrink-0 overflow-hidden rounded-lg bg-[#101624]"><MoviePoster src={moviePosterUrl(item.movie.homeImgPoster)} alt={movieTitle(item.movie)}/></div>
     <div className="flex min-w-0 flex-1 flex-col gap-2">
      <h3 className="break-words text-base font-semibold text-[#F3F4F6]">{movieTitle(item.movie)}</h3>
      {item.movie.specs?.year&&<p className="text-sm text-[#6B7280]">{item.movie.specs.year}</p>}
      <p className="break-words text-sm text-[#6B7280]">{item.movie.genre?.uz?.join(', ')}</p>
      {(item.movie.ratingImdb!=null||item.movie.ratingKinopoisk!=null)&&<p className="text-sm text-[#F3F4F6]">{item.movie.ratingImdb!=null?`IMDb ${item.movie.ratingImdb}`:`Kinopoisk ${item.movie.ratingKinopoisk}`}</p>}
      <p className="mt-auto text-xs text-[#6B7280]">ID {item.id} · Qo‘shilgan: {addedTime(item.createdAt)}</p>
      <div className="flex flex-wrap items-center gap-2 pt-2"><EditMovieButton movie={item.movie} loadMovie={()=>loadMovie(item.id)} onSaved={onChanged} onDeleted={()=>onDeleted(item)}/></div>
     </div>
    </>:<>
     <ShortVideoPreview short={item.short} className="w-28"/>
     <div className="flex min-w-0 flex-1 flex-col gap-2">
      <h3 className="break-words text-base font-semibold text-[#F3F4F6]">{item.short.title}</h3>
      <p className="line-clamp-3 break-words text-sm text-[#6B7280]">{item.short.description}</p>
      <ShortMovieCard movie={item.short.movie} movieId={item.short.movieId}/>
      <p className="mt-auto text-xs text-[#6B7280]">Qo‘shilgan: {addedTime(item.createdAt)}</p>
      <ShortActions short={item.short} onSaved={onShortSaved} onDeleted={()=>onDeleted(item)}/>
     </div>
    </>}
   </article>
  </li>)}
  {loading&&Array.from({length:4},(_,index)=><li key={`loading-${index}`} aria-hidden="true" className="flex animate-pulse gap-4 rounded-xl border border-[rgba(40,70,130,0.35)] bg-[#070A12] p-3">
   <div className="h-44 w-28 shrink-0 rounded-lg bg-[#101624]"/><div className="flex flex-1 flex-col gap-3"><div className="h-5 w-3/4 rounded bg-[#101624]"/><div className="h-12 rounded bg-[#101624]"/><div className="mt-auto h-4 w-1/2 rounded bg-[#101624]"/></div>
  </li>)}
 </ul>;
}
