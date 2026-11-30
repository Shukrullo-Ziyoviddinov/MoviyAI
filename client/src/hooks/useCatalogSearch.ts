"use client";
import { useEffect, useState, useSyncExternalStore } from 'react';
import { fetchCatalogSearch } from '@/api/catalog-search';
import { createCatalogSearch } from '@/components/search/catalog-search-controller';

export function useCatalogSearch(query: string, active: boolean) {
  const [search] = useState(() => createCatalogSearch(fetchCatalogSearch));
  const state = useSyncExternalStore(search.subscribe, search.getSnapshot, search.getSnapshot);
  useEffect(() => { search.start(active ? query : ''); return () => search.cancel(); }, [search, query, active]);
  const matches = active && state.query === query.replace(/\s+/g, ' ').trim();
  return { ...state, search, items: matches ? state.items : [], loaded: matches && state.loaded,
    loading: active && (!matches || state.loading), error: matches && state.error, hasMore: matches && state.hasMore };
}
