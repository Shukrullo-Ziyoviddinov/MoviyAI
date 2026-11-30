import { apiBaseUrl, type Movie } from './movies';
export type AdminShort = { id: string; movieId: number; title: string; description: string; duration: number; videoUrl: string; thumbnailUrl: string; movie: Movie | null };
export type AdminShortPage = { items: AdminShort[]; hasMore: boolean; nextCursor: string | null };
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = window.localStorage.getItem('moviyai-admin-session');
  if (!token) throw Error('Admin hisobiga qayta kiring.');
  const headers = new Headers(init.headers); headers.set('Authorization', `Bearer ${token}`); headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${apiBaseUrl}/api/admin/shorts${path}`, { ...init, headers, cache: 'no-store', signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000) });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) throw Error(response.status < 500 && typeof body?.error === 'string' ? body.error : 'Server bilan bog‘lanib bo‘lmadi. Qayta urinib ko‘ring.');
  return body.data as T;
}
export const fetchAdminShorts = (q: string, cursor: string | null, signal: AbortSignal) => request<AdminShortPage>(`?${new URLSearchParams({ q, ...(cursor ? { cursor } : {}) })}`, { signal });
export const updateAdminShort = (id: string, data: { title: string; description: string; movieId: number }) => request<AdminShort>(`/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteAdminShort = (id: string) => request<{ id: string; cleanupPending: boolean }>(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
export type ShortUploadStatus = { id: string; status: string; shortId: string | null };
export const reserveShortUpload = (data: { title: string; description: string; movieId: number; size: number; type: string; duration?: number }) => request<{ id: string; url: string }>('/uploads', { method: 'POST', body: JSON.stringify(data) });
export const finishShortUpload = (id: string) => request<ShortUploadStatus>(`/uploads/${id}/complete`, { method: 'POST' });
export const getShortUploadStatus = (id: string, signal: AbortSignal) => request<ShortUploadStatus>(`/uploads/${id}`, { signal });
export async function putShortVideo(url: string, file: File) {
  const response = await fetch(url, { method: 'PUT', body: file, headers: { 'Content-Type': file.type }, signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw Error('Videoni R2 ga yuklab bo‘lmadi. Qayta urining.');
}
export async function refreshShortPreview(id: string): Promise<Pick<AdminShort, 'videoUrl' | 'thumbnailUrl'>> {
  const response = await fetch(`${apiBaseUrl}/api/shorts/${encodeURIComponent(id)}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error('Video yuklanmadi.');
  const body = await response.json(); if (!body.ok) throw Error('Video yuklanmadi.'); return body.data;
}
export async function searchShortMovies(query: string, signal: AbortSignal): Promise<Movie[]> {
  const text = query.trim(), numeric = /^\d+$/.test(text);
  const path = !text ? '/api/movies' : numeric ? `/api/movies/${encodeURIComponent(text)}` : `/api/catalog-search?${new URLSearchParams({ q: text })}`;
  const response = await fetch(`${apiBaseUrl}${path}`, { signal, cache: 'no-store' });
  if (response.status === 404) return [];
  if (!response.ok) throw Error('Kinolarni yuklab bo‘lmadi.');
  const body = await response.json();
  return !text ? Array.isArray(body.data) ? body.data : [] : numeric ? body.data ? [body.data] : [] : body.data?.items ?? [];
}
