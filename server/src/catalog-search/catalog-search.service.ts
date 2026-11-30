import { readCatalogSearch } from './catalog-search.repository.js';
import { catalogSearchQuery, decodeSearchPosition, encodeSearchCursor } from './catalog-search.validation.js';
import { fuzzyWordPattern } from './catalog-search-fuzzy.js';

/** Catalogue-only, read-only search. Never calls AI or writes search history/popularity. */
export async function searchCatalog(raw: unknown, read = readCatalogSearch) {
  const parsed = catalogSearchQuery.safeParse(raw);
  if (!parsed.success) throw Object.assign(new Error('Invalid catalogue search'), { status: 400 });
  const { q, cursor, limit } = parsed.data;
  const position = decodeSearchPosition(q, cursor);
  let approximate = position.approximate;
  let rows = await read(q, position.id, limit, approximate);
  if (!cursor && !rows.length && q.split(' ').some(word => fuzzyWordPattern(word))) {
    approximate = true;
    rows = await read(q, 0, limit, true);
  }
  const items = rows.slice(0, limit), hasMore = rows.length > limit;
  return { items, hasMore, approximate: approximate && items.length > 0,
    nextCursor: hasMore ? encodeSearchCursor(q, items.at(-1)!.id, approximate) : null };
}
