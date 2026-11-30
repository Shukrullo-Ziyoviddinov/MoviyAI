import {
  fetchWishlistIds,
  fetchWishlistMovies,
  toggleWishlistMovie,
  clearWishlistMovies,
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
  isSaved: (movieId: number) => boolean;
  clear: () => void;
};

let revision = 0;
export const useWishlistStore = create<WishlistState>((set, get) => ({
  movieIds: [],
  movies: [],
  loaded: false,
  loading: false,
  clearing: false,

  isSaved: (movieId) => get().movieIds.includes(movieId),

  clear: () => { revision++; set({ movieIds: [], movies: [], loaded: false, loading: false, clearing: false }); },
  clearAll: async () => {
    if (get().clearing) throw new Error('Wishlist clear in progress');
    const version = ++revision;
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
    const version = revision;

    set({ loading: true });
    try {
      const ids = await fetchWishlistIds();
      if (version === revision) set({ movieIds: ids, loaded: true });
    } catch {
      if (version === revision) set({ movieIds: [], loaded: true });
    } finally {
      if (version === revision) set({ loading: false });
    }
  },

  loadMovies: async (force = false) => {
    if (get().clearing) return;
    const version = revision;
    if (get().loading && !force) return;
    set({ loading: true });
    try {
      const [movies, ids] = await Promise.all([
        fetchWishlistMovies(),
        fetchWishlistIds(),
      ]);
      if (version === revision) set({ movies, movieIds: ids, loaded: true });
    } catch {
      if (version === revision) set({ movies: [], movieIds: [], loaded: true });
    } finally {
      if (version === revision) set({ loading: false });
    }
  },

  toggle: async (movieId) => {
    if (get().clearing) throw new Error('Wishlist clear in progress');
    const version = revision;
    const result = await toggleWishlistMovie(movieId);
    if (version !== revision) return result.saved;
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
