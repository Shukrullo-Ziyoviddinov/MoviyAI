'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { fetchShorts } from '@/api/shorts';
import { createShortsFeed } from '@/components/shorts/shorts-feed';
export function useShortsFeed(anchor?: string) {
  const [feed] = useState(() => createShortsFeed((params, signal) => fetchShorts({ ...params, limit: '12' }, signal), anchor));
  const state = useSyncExternalStore(feed.subscribe, feed.getSnapshot, feed.getSnapshot);
  useEffect(() => {
    void feed.load();
    const resume = () => { if (!document.hidden && feed.getSnapshot().error) feed.retry(); };
    window.addEventListener('online', resume); window.addEventListener('focus', resume);
    return () => { feed.cancel(); window.removeEventListener('online', resume); window.removeEventListener('focus', resume); };
  }, [feed]);
  return { ...state, feed };
}
