'use client';
import { useEffect, useState } from 'react';
import { fetchMovieComments, fetchSimilarMovies, fetchSimilarTrailers, type Movie, type MovieComment } from '@/api/movies';

/** Secondary requests never block the movie heading, poster or watch button. */
export function useMovieExtras(id: number, enabled: boolean, trailerOpen: boolean, onComments: (comments: MovieComment[], count: number) => void) {
  const [similar, setSimilar] = useState<Movie[] | null>(null), [trailers, setTrailers] = useState<Movie[] | null>(null), [commentsLoaded, setCommentsLoaded] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetchMovieComments(id, 50, controller.signal).then(result => {
      if (!controller.signal.aborted) onComments(result.comments ?? [], result.commentCount);
    }).catch(() => {}).finally(() => { if (!controller.signal.aborted) setCommentsLoaded(true); });
    void fetchSimilarMovies(id, 16, controller.signal).then(result => { if (!controller.signal.aborted) setSimilar(result); }).catch(() => { if (!controller.signal.aborted) setSimilar([]); });
    return () => controller.abort();
  }, [id, enabled, onComments]);
  useEffect(() => {
    if (!enabled || !trailerOpen || trailers !== null) return;
    const controller = new AbortController();
    void fetchSimilarTrailers(id, 12, controller.signal).then(result => { if (!controller.signal.aborted) setTrailers(result); }).catch(() => { if (!controller.signal.aborted) setTrailers([]); });
    return () => controller.abort();
  }, [id, enabled, trailerOpen, trailers]);
  return { similar, trailers, commentsLoading: enabled && !commentsLoaded, similarLoading: enabled && similar === null };
}
