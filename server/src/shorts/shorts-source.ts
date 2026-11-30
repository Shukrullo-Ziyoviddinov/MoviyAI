import { env } from '../config/env.js';
import { validateVideoUrl } from '../ai/video-import/services/video-url.service.js';
import type { ChatImageUrl } from '../ai/types/movie-search.types.js';
export type ShortsSource = { kind: 'r2'; key: string } | { kind: 'telegram'; updateId: string } | { kind: 'youtube'; url: string };
/** Only references already owned by the recognition pipeline, never arbitrary URLs. */
export function shortsSource(video: ChatImageUrl, config = env): ShortsSource {
  const url = new URL(video.fileUri);
  if (url.origin === new URL(config.publicUrl).origin) {
    const match = url.pathname.match(/^\/api\/telegram\/media\/(\d+)$/);
    if (match) return { kind: 'telegram', updateId: match[1] };
  }
  if (config.r2Endpoint) {
    const endpoint = new URL(config.r2Endpoint), virtual = new URL(config.r2Endpoint);
    virtual.hostname = `${config.r2Bucket}.${endpoint.hostname}`;
    const path = decodeURIComponent(url.pathname), prefix = `/${config.r2Bucket}/`;
    const key = url.origin === endpoint.origin && path.startsWith(prefix) ? path.slice(prefix.length)
      : url.origin === virtual.origin ? path.slice(1) : '';
    if (/^(?:chatvideo\/[\w-]+\/[\w-]+\/0-[a-f0-9]{64}|videoimport\/[a-f0-9]{64}\/[a-f0-9]{64}\.(?:mp4|webm))$/.test(key)) return { kind: 'r2', key };
  }
  if (video.analysisSeconds) {
    const source = validateVideoUrl(video.fileUri);
    if (source.platform === 'youtube' && !source.needsResolution) return { kind: 'youtube', url: source.canonicalUrl };
  }
  throw Error('SHORTS_SOURCE_UNSUPPORTED');
}
