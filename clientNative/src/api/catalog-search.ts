import { api } from './client';
import type { MovieCardData } from '@/src/types/movie';
export type CatalogSearchPage = { items: MovieCardData[]; nextCursor: string | null; hasMore: boolean; approximate?: boolean };
export async function fetchCatalogSearch(query: string, cursor: string | null, signal: AbortSignal): Promise<CatalogSearchPage> {
  const { data } = await api.get<{ ok: boolean; data: CatalogSearchPage }>('/api/catalog-search', { params: { q: query, ...(cursor ? { cursor } : {}) }, signal });
  if (!data.ok || !data.data) throw new Error('Catalogue search unavailable');
  return data.data;
}
