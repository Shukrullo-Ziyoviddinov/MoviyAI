import { apiBaseUrl } from './client';
import type { Movie } from './movies';
export type ShortMovie = Pick<Movie, 'id' | 'title' | 'catalogIdentity' | 'homeImgPoster' | 'genre' | 'ratingImdb' | 'ratingKinopoisk'>;
export interface ShortVideo { id: string; movieId: number; title: string; description: string; videoUrl: string; thumbnailUrl: string; duration: number; movie?: ShortMovie | null }
export interface ShortsPage { items: ShortVideo[]; hasMore: boolean; hasPrevious: boolean; nextCursor: string | null; previousCursor: string | null }
export async function fetchShorts(params: { cursor?: string; around?: string; direction?: 'next' | 'previous' }, signal: AbortSignal): Promise<ShortsPage> {
  const response = await fetch(`${apiBaseUrl}/api/shorts?${new URLSearchParams(params)}`, { signal, cache: 'no-store' });
  if (!response.ok) throw Error('SHORTS_UNAVAILABLE');
  const body = await response.json(); if (!body.ok || !Array.isArray(body.data?.items)) throw Error('SHORTS_UNAVAILABLE'); return body.data;
}
export async function refreshShort(id: string, signal: AbortSignal): Promise<ShortVideo> {
  const response = await fetch(`${apiBaseUrl}/api/shorts/${encodeURIComponent(id)}`, { signal, cache: 'no-store' });
  if (!response.ok) throw Error('SHORTS_UNAVAILABLE'); const body = await response.json(); if (!body.ok) throw Error('SHORTS_UNAVAILABLE'); return body.data;
}
