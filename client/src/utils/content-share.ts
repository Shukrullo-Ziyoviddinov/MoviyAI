import { shortLaunchId, shortShareUrl } from './shorts-share';
export type ShareKind = 'short' | 'movie';
export function contentShareUrl(kind: ShareKind, id: string | number, origin: string, botUsername?: string) {
  if (kind === 'short') return shortShareUrl(String(id), origin, botUsername);
  const value = String(id);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw Error('Invalid movie ID');
  if (botUsername !== undefined) {
    if (!/^[a-zA-Z0-9_]{5,32}$/.test(botUsername)) throw Error('Invalid bot username');
    return `https://t.me/${botUsername}?startapp=movie_${value}`;
  }
  return new URL(`/movie/${value}`, origin).href;
}
export function contentLaunchPath(initData: string, query: string) {
  const short = shortLaunchId(initData, query);
  if (short) return `/shorts/${short}`;
  if (!initData) return '';
  const payload = new URLSearchParams(initData).get('start_param') || new URLSearchParams(query).get('tgWebAppStartParam') || '';
  const shared = /^result_([a-f0-9]{64})$/.exec(payload);
  if (shared) return `/telegram/shared/${shared[1]}`;
  const match = /^movie_([1-9]\d*)$/.exec(payload);
  return match && Number.isSafeInteger(Number(match[1])) ? `/movie/${match[1]}` : '';
}
