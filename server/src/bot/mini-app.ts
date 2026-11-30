import { telegram } from './api.js';

// Only public bot metadata is exposed; credentials never leave this service.
let cached: { username: string; expires: number } | undefined;
let pending: Promise<string> | undefined;
export function miniAppUsername(): Promise<string> {
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.username);
  if (!pending) pending = telegram<{ username?: string }>('getMe', {}, { timeoutMs: 5000 }).then(bot => {
    if (!bot.username || !/^[a-zA-Z0-9_]{5,32}$/.test(bot.username)) throw new Error('Bot metadata unavailable');
    cached = { username: bot.username, expires: Date.now() + 3600000 };
    return bot.username;
  }).finally(() => { pending = undefined; });
  return pending;
}
