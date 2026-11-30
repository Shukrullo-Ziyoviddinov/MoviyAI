import { apiBaseUrl } from './client';
import type { HomeMovie } from './movies';
export type CatalogSearchPage = { items: HomeMovie[]; nextCursor: string | null; hasMore: boolean; approximate?: boolean };
export async function fetchCatalogSearch(query: string, cursor: string | null, signal: AbortSignal): Promise<CatalogSearchPage> {
  const params = new URLSearchParams({ q: query, ...(cursor ? { cursor } : {}) });
  const response = await fetch(`${apiBaseUrl}/api/catalog-search?${params}`, { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
  if (!response.ok) throw new Error('Catalogue search unavailable');
  const data = await response.json();
  if (!data.ok || !data.data) throw new Error('Catalogue search unavailable');
  return data.data;
}
