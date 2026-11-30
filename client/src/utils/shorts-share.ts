export function shortShareUrl(id: string, origin: string, botUsername?: string) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new Error('Invalid short ID');
  if (botUsername !== undefined) {
    if (!/^[a-zA-Z0-9_]{5,32}$/.test(botUsername)) throw new Error('Invalid bot username');
    return `https://t.me/${botUsername}?startapp=short_${id}`;
  }
  return new URL(`/shorts/${id}`, origin).href;
}

export function shortLaunchId(initData: string, query: string) {
  if (!initData) return '';
  const payload = new URLSearchParams(initData).get('start_param') || new URLSearchParams(query).get('tgWebAppStartParam') || '';
  return /^short_[a-f0-9]{24}$/.test(payload) ? payload.slice(6) : '';
}
