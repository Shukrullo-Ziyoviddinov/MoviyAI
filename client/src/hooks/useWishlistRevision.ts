"use client";
import { useSyncExternalStore } from 'react';
import { wishlistSubscribe, wishlistSnapshot } from '@/stores/wishlist-events';
export function useWishlistRevision() { return useSyncExternalStore(wishlistSubscribe, wishlistSnapshot, () => 0); }
