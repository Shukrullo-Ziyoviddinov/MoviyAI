import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { fetchShorts } from '@/src/api/shorts';
import { createShortsFeed } from '@/components/shorts/shorts-feed';
export function useShortsFeed(anchor?: string) {
  const [feed] = useState(() => createShortsFeed(fetchShorts, anchor));
  const state = useSyncExternalStore(feed.subscribe, feed.getSnapshot, feed.getSnapshot);
  useEffect(() => {
    void feed.load();
    const subscription = AppState.addEventListener('change', status => { if (status === 'active' && feed.getSnapshot().error) feed.retry(); });
    return () => { feed.cancel(); subscription.remove(); };
  }, [feed]);
  return { ...state, feed };
}
