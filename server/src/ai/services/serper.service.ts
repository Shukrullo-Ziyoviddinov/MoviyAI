import {recordSerperUsage} from '../utils/serper-usage.js';
import {operationSignal,operationCheck,chatCheckpoint,checkpointKey} from '../utils/chat-operation.js';
import { SerperResultCache } from '../utils/serper-result-cache.js';
import { AI_CONFIG } from '../config/ai.config.js';
import type {
  SerperImagesResponse,
  SerperSearchOptions,
  SerperSearchResponse,
  SerperVideosResponse,
} from '../types/serper.types.js';

const SERPER_BASE_URL = 'https://google.serper.dev';
const REQUEST_TIMEOUT_MS = 15_000;
const resultCache = new SerperResultCache();

export class SerperError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = 'SerperError';
  }
}

async function requestFresh<T>(
  endpoint: 'search' | 'images' | 'videos',
  query: string,
  options: SerperSearchOptions,
  signal?: AbortSignal,
): Promise<T> {
  const apiKey = AI_CONFIG.serperApiKey?.trim();
  if (!apiKey) {
    throw new SerperError('SERPER_API_KEY sozlanmagan.');
  }
  const q = query.trim();
  if (!q) {
    throw new SerperError('Qidiruv matni bo‘sh bo‘lmasligi kerak.');
  }
  if (options.num !== undefined &&
      (!Number.isInteger(options.num) || options.num < 1 || options.num > 100)) {
    throw new SerperError('Natijalar soni 1 dan 100 gacha butun son bo‘lishi kerak.');
  }
  if (options.page !== undefined &&
      (!Number.isInteger(options.page) || options.page < 1)) {
    throw new SerperError('Sahifa raqami musbat butun son bo‘lishi kerak.');
  }

  operationCheck(); signal?.throwIfAborted();
  const cacheKey = checkpointKey('serper-public-result-v1', [apiKey, endpoint, q,
    Object.entries(options).filter(([,value]) => value !== undefined).sort(([a],[b]) => a.localeCompare(b))]);
  const cached = resultCache.get<T>(cacheKey);
  if (cached !== undefined) {
    recordSerperUsage('cache-hit',endpoint);
    return cached;
  }
  recordSerperUsage('request',endpoint);
  let response: Response;
  try {
    response = await fetch(`${SERPER_BASE_URL}/${endpoint}`, {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q, ...options }),
      signal: signal ? AbortSignal.any([operationSignal(REQUEST_TIMEOUT_MS), signal]) : operationSignal(REQUEST_TIMEOUT_MS),
    });
  } catch {
    // Do not expose request headers or credentials in errors.
    throw new SerperError('Serper bilan ulanishda xato yoki kutish vaqti tugadi.');
  }

  if (!response.ok) {
    throw new SerperError(
      `Serper so‘rovi bajarilmadi (HTTP ${response.status}).`,
      response.status,
    );
  }

  try {
    const data = await response.json() as T;
    operationCheck(); signal?.throwIfAborted();
    const payload = data as { organic?: unknown[]; images?: unknown[]; videos?: unknown[]; knowledgeGraph?: unknown; answerBox?: unknown; credits?: number };
    const results = endpoint === 'search' ? payload.organic : endpoint === 'images' ? payload.images : payload.videos;
    if (results?.length || endpoint === 'search' && (payload.knowledgeGraph || payload.answerBox)) resultCache.set(cacheKey, data);
    recordSerperUsage('response',endpoint,payload.credits);
    return data;
  } catch {
    throw new SerperError('Serper javobi JSON formatida emas.');
  }
}

function request<T>(endpoint:'search'|'images'|'videos',query:string,options:SerperSearchOptions,signal?:AbortSignal):Promise<T>{
 signal?.throwIfAborted();
 let started=false;
 return chatCheckpoint(checkpointKey('serper-v1',[endpoint,query,options]),()=>{started=true;return requestFresh<T>(endpoint,query,options,signal);})
  .then(value=>{if(!started)recordSerperUsage('cache-hit',endpoint);return value;});
}
export function searchWeb(
  query: string,
  options: SerperSearchOptions = {},
  signal?: AbortSignal,
): Promise<SerperSearchResponse> {
  return request('search', query, options, signal);
}

export function searchImages(
  query: string,
  options: SerperSearchOptions = {},
): Promise<SerperImagesResponse> {
  return request('images', query, options);
}
export function searchVideos(query:string,options:SerperSearchOptions={}):Promise<SerperVideosResponse>{
  return request('videos',query,options);
}
