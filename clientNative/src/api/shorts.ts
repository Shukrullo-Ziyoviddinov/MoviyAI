import { api } from './client';
import type { Movie } from '@/src/types/movie';
export type ShortMovie = Pick<Movie, 'id' | 'title' | 'catalogIdentity' | 'homeImgPoster' | 'genre' | 'ratingImdb' | 'ratingKinopoisk'>;
export interface ShortVideo { id: string; movieId: number; title: string; description: string; videoUrl: string; thumbnailUrl: string; duration: number; movie?: ShortMovie | null; likeCount?: number }
export interface ShortsPage { items: ShortVideo[]; hasMore: boolean; hasPrevious: boolean; nextCursor: string | null; previousCursor: string | null }
export async function fetchShorts(params: { cursor?: string; around?: string; direction?: 'next' | 'previous'; limit?: string }, signal?: AbortSignal): Promise<ShortsPage> {
  const { data } = await api.get('/api/shorts', { params: { limit: '12', ...params }, signal, timeout: 20000 });
  if (!data?.ok || !Array.isArray(data.data?.items)) throw Error('SHORTS_UNAVAILABLE');
  return data.data;
}
export async function refreshShort(id: string, signal?: AbortSignal): Promise<ShortVideo> {
  const { data } = await api.get(`/api/shorts/${encodeURIComponent(id)}`, { signal });
  if (!data?.ok || data.data?.id !== id) throw Error('SHORTS_UNAVAILABLE');
  return data.data;
}
export type ShortLikeState = { shortId: string; liked: boolean; likeCount: number };
export async function fetchShortLike(id: string, signal?: AbortSignal): Promise<ShortLikeState> {
  const { data } = await api.get(`/api/shorts/${id}/like`, { signal });
  if (!data?.ok || data.data?.shortId !== id) throw Error('SHORT_LIKE_UNAVAILABLE'); return data.data;
}
export async function setShortLike(id: string, liked: boolean): Promise<ShortLikeState> {
  const { data } = await api.put(`/api/shorts/${id}/like`, { liked });
  if (!data?.ok || data.data?.shortId !== id) throw Error('SHORT_LIKE_UNAVAILABLE'); return data.data;
}
export function nativeShortShare(id: string) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw Error('SHORT_ID');
  return `https://www.moviyai.uz/shorts/${id}`;
}
