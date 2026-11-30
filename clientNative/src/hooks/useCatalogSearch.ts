import { useCallback, useState, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { fetchCatalogSearch } from '@/src/api/catalog-search';
import { createCatalogSearch } from '@/src/search/catalog-search-controller';

export function useCatalogSearch(query: string) {
  const [search] = useState(() => createCatalogSearch(fetchCatalogSearch));
  const state = useSyncExternalStore(search.subscribe, search.getSnapshot, search.getSnapshot);
  useFocusEffect(useCallback(() => {
    const current = search.getSnapshot();
    if (!current.loaded || current.query !== query.replace(/\s+/g, ' ').trim()) search.start(query);
    return () => search.cancel();
  }, [search, query]));
  const matches = state.query === query.replace(/\s+/g, ' ').trim();
  return { ...state, search, items: matches ? state.items : [], loaded: matches && state.loaded,
    loading: !matches || state.loading, error: matches && state.error, hasMore: matches && state.hasMore };
}
