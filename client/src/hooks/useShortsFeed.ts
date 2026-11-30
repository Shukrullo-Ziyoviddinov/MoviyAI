'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { fetchShorts } from '@/api/shorts';
import { createShortsFeed } from '@/components/shorts/shorts-feed';
export function useShortsFeed(anchor?: string) {
  const [feed] = useState(() => createShortsFeed(fetchShorts, anchor));
  const state = useSyncExternalStore(feed.subscribe, feed.getSnapshot, feed.getSnapshot);
  useEffect(() => { void feed.load(); return () => feed.cancel(); }, [feed]);
  return { ...state, feed };
}
