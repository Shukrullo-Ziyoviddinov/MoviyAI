"use client";
import { useEffect, useState } from 'react';
import { fetchWishlistIds } from '@/api/wishlist';
import { useAuth } from '@/components/auth/auth-state';
import { useChat } from '@/components/chat/chat-state';
import { useWishlistRevision } from './useWishlistRevision';

/** Shared counts for Profile and Settings, scoped to the currently signed-in account. */
export function useSavedItemCounts() {
  const { token, profile } = useAuth(), { conversations, initialized } = useChat();
  const revision = useWishlistRevision();
  const [wishlist, setWishlist] = useState<{ owner: string | null; count: number } | null>(null);
  useEffect(() => {
    let alive = true;
    fetchWishlistIds().then(ids => { if (alive) setWishlist({ owner: token, count: ids.length }); })
      .catch(() => { if (alive) setWishlist({ owner: token, count: 0 }); });
    return () => { alive = false; };
  }, [token, revision]);
  return {
    moviesCount: profile && wishlist?.owner === token ? wishlist.count : 0,
    chatsCount: profile && initialized ? conversations.length : 0,
  };
}
