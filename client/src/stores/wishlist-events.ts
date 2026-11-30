let revision = 0;
const listeners = new Set<() => void>();
export const wishlistSnapshot = () => revision;
export const wishlistSubscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function notifyWishlistCleared() { revision++; listeners.forEach(listener => listener()); }
export const notifyWishlistChanged = notifyWishlistCleared;
