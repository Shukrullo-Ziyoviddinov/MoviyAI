import { createHash } from 'node:crypto';
import { z } from 'zod';

export function normalizeCatalogQuery(value: string) {
  return value.normalize('NFKC').replace(/[‘’ʻʼ`´]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}
export const catalogSearchQuery = z.object({
  q: z.string().max(120).transform(normalizeCatalogQuery).pipe(z.string().min(1).max(120)),
  limit: z.coerce.number().int().min(1).max(24).default(24),
  cursor: z.string().regex(/^[\w-]+$/).max(512).optional(),
}).strict();
function queryKey(query: string) { return createHash('sha256').update(query).digest('hex').slice(0, 24); }
export function encodeSearchCursor(query: string, id: number, approximate = false) {
  return Buffer.from(JSON.stringify({ q: queryKey(query), id, ...(approximate ? { approximate: true } : {}) })).toString('base64url');
}
export function decodeSearchCursor(query: string, cursor?: string): number {
  return decodeSearchPosition(query, cursor).id;
}
export function decodeSearchPosition(query: string, cursor?: string) {
  if (!cursor) return { id: 0, approximate: false };
  try {
    const parsed = z.object({ q: z.literal(queryKey(query)), id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), approximate: z.boolean().default(false) }).strict()
      .parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
    return { id: parsed.id, approximate: parsed.approximate };
  } catch { throw Object.assign(new Error('Invalid search cursor'), { status: 400 }); }
}
