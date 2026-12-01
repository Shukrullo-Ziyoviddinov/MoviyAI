import {
  fetchWishlistIds,
  fetchWishlistMovies,
  toggleWishlistMovie,
  clearWishlistMovies,
  setWishlistMovie,
} from '@/src/api/wishlist';
import type { Movie } from '@/src/types/movie';
import { create } from 'zustand';

type WishlistState = {
  movieIds: number[];
  movies: Movie[];
  loaded: boolean;
  loading: boolean;
  clearing: boolean;
  clearAll: () => Promise<void>;
  loadIds: (force?: boolean) => Promise<void>;
  loadMovies: (force?: boolean) => Promise<void>;
  toggle: (movieId: number) => Promise<boolean>;
  setSaved: (movieId: number, saved: boolean) => Promise<boolean>;
  isSaved: (movieId: number) => boolean;
  clear: () => void;
};

let revision = 0;
let writeOrder = 0;
const changes = new Map<number, { order: number; saved: boolean }>();
function recordChange(movieId: number, saved: boolean) { changes.set(movieId, { order: ++writeOrder, saved }); }
function mergeRead(ids: number[], started: number) {
  const merged = new Set(ids);
  for (const [id, change] of changes) if (change.order > started) { if (change.saved) merged.add(id); else merged.delete(id); }
  return [...merged];
}
export const useWishlistStore = create<WishlistState>((set, get) => ({
  movieIds: [],
  movies: [],
  loaded: false,
  loading: false,
  clearing: false,

  isSaved: (movieId) => get().movieIds.includes(movieId),

  clear: () => { revision++; changes.clear(); set({ movieIds: [], movies: [], loaded: false, loading: false, clearing: false }); },
  clearAll: async () => {
    if (get().clearing) throw new Error('Wishlist clear in progress');
    const version = ++revision;
    changes.clear();
    set({ clearing: true, loading: false });
    try {
      await clearWishlistMovies();
      if (version === revision) set({ movieIds: [], movies: [], loaded: true });
    } finally { if (version === revision) set({ clearing: false }); }
  },

  loadIds: async (force = false) => {
    if (get().clearing) return;
    if (get().loading) return;
    if (get().loaded && !force) return;
    const version = revision, started = writeOrder;

    set({ loading: true });
    try {
      const ids = await fetchWishlistIds();
      if (version === revision) set({ movieIds: mergeRead(ids, started), loaded: true });
    } catch {
      if (version === revision) set({ loaded: true });
    } finally {
      if (version === revision) set({ loading: false });
    }
  },

  loadMovies: async (force = false) => {
    if (get().clearing) return;
    const version = revision, started = writeOrder;
    if (get().loading && !force) return;
    set({ loading: true });
    try {
      const [movies, ids] = await Promise.all([
        fetchWishlistMovies(),
        fetchWishlistIds(),
      ]);
      if (version === revision) {
        const movieIds = mergeRead(ids, started);
        set({ movies: movies.filter(movie => movieIds.includes(movie.id)), movieIds, loaded: true });
      }
    } catch {
      if (version === revision) set({ loaded: true });
    } finally {
      if (version === revision) set({ loading: false });
    }
  },

  setSaved: async (movieId, saved) => {
    if (get().clearing) throw Error('Wishlist clear in progress');
    const version = revision;
    const result = await setWishlistMovie(movieId, saved);
    if (version === revision) {
      recordChange(movieId, result.saved);
      set(state => ({ movieIds: result.saved ? [...new Set([...state.movieIds, movieId])] : state.movieIds.filter(id => id !== movieId), movies: result.saved ? state.movies : state.movies.filter(movie => movie.id !== movieId) }));
    }
    return result.saved;
  },
  toggle: async (movieId) => {
    if (get().clearing) throw new Error('Wishlist clear in progress');
    const version = revision;
    const result = await toggleWishlistMovie(movieId);
    if (version !== revision) return result.saved;
    recordChange(movieId, result.saved);
    set((state) => {
      const exists = state.movieIds.includes(movieId);
      let movieIds = state.movieIds;
      let movies = state.movies;

      if (result.saved && !exists) {
        movieIds = [movieId, ...state.movieIds];
      } else if (!result.saved && exists) {
        movieIds = state.movieIds.filter((id) => id !== movieId);
        movies = state.movies.filter((m) => m.id !== movieId);
      }

      return { movieIds, movies };
    });
    return result.saved;
  },
}));
