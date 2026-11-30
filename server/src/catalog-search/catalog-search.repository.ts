import { Movie } from '../models/Movie.js';
import { fuzzyWordPattern } from './catalog-search-fuzzy.js';
import type { ListingCard } from '../movie-listing/types/movie-listing.types.js';

const fields = ['title.uz', 'title.ru', 'catalogIdentity.originalTitle', 'catalogIdentity.nameKeys'];
export function catalogSearchFilter(query: string, afterId: number, approximate = false) {
  return { id: { $gt: afterId }, $and: query.split(' ').map(word => {
    const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['‘’ʻʼ`´]?");
    return { $or: [
      ...fields.map(field => ({ [field]: { $regex: approximate ? fuzzyWordPattern(word) ?? literal : literal, $options: 'i' } })),
      ...(/^\d{4}$/.test(word) ? [{ 'specs.year': Number(word) }] : []),
    ] };
  }) };
}
export async function readCatalogSearch(query: string, afterId: number, limit: number, approximate = false): Promise<ListingCard[]> {
  return Movie.find(catalogSearchFilter(query, afterId, approximate)).select({ _id: 0, id: 1, categoryName: 1, title: 1, homeImgPoster: 1,
    ratingImdb: 1, ratingKinopoisk: 1, 'catalogIdentity.originalTitle': 1 }).sort({ id: 1 }).limit(limit + 1).maxTimeMS(5000).lean() as unknown as Promise<ListingCard[]>;
}
