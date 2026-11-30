import { apiBaseUrl, readAuthToken } from './client';
import type { Movie } from './movies';
export type ShortMovie = Pick<Movie, 'id' | 'title' | 'catalogIdentity' | 'homeImgPoster' | 'genre' | 'ratingImdb' | 'ratingKinopoisk'>;
export interface ShortVideo { id: string; movieId: number; title: string; description: string; videoUrl: string; thumbnailUrl: string; duration: number; movie?: ShortMovie | null; likeCount?: number }
export interface ShortsPage { items: ShortVideo[]; hasMore: boolean; hasPrevious: boolean; nextCursor: string | null; previousCursor: string | null }
export async function fetchShorts(params: { cursor?: string; around?: string; direction?: 'next' | 'previous'; limit?: string }, signal: AbortSignal): Promise<ShortsPage> {
  const response = await fetch(`${apiBaseUrl}/api/shorts?${new URLSearchParams(params)}`, { signal, cache: 'no-store' });
  if (!response.ok) throw Error('SHORTS_UNAVAILABLE');
  const body = await response.json(); if (!body.ok || !Array.isArray(body.data?.items)) throw Error('SHORTS_UNAVAILABLE'); return body.data;
}
export async function fetchLatestShorts(signal = AbortSignal.timeout(15000)): Promise<ShortVideo[]> {
  return (await fetchShorts({ limit: '7' }, signal)).items;
}
export async function refreshShort(id: string, signal: AbortSignal): Promise<ShortVideo> {
  const response = await fetch(`${apiBaseUrl}/api/shorts/${encodeURIComponent(id)}`, { signal, cache: 'no-store' });
  if (!response.ok) throw Error('SHORTS_UNAVAILABLE'); const body = await response.json(); if (!body.ok) throw Error('SHORTS_UNAVAILABLE'); return body.data;
}
export type ShortLikeState = { shortId: string; liked: boolean; likeCount: number };
async function shortLikeRequest(id: string, signal: AbortSignal, liked?: boolean): Promise<ShortLikeState> {
  const token = readAuthToken();
  if (liked != null && !token) throw Error('LOGIN_REQUIRED');
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (liked != null) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${apiBaseUrl}/api/shorts/${encodeURIComponent(id)}/like`, {
    method: liked == null ? 'GET' : 'PUT', headers, cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    keepalive: liked != null,
    ...(liked == null ? {} : { body: JSON.stringify({ liked }) }),
  });
  const body = await response.json();
  if (!response.ok || !body?.ok || body.data?.shortId !== id || typeof body.data.liked !== 'boolean' || !Number.isSafeInteger(body.data.likeCount) || body.data.likeCount < 0) throw Error('SHORT_LIKE_UNAVAILABLE');
  return body.data;
}
export const fetchShortLike = (id: string, signal: AbortSignal) => shortLikeRequest(id, signal);
export const setShortLike = (id: string, liked: boolean, signal: AbortSignal) => shortLikeRequest(id, signal, liked);
