import { catalogNameKey } from './catalog-identity.js';
import { isPublicHttpsUrl } from '../validators/catalog.validator.js';

/** Accept only the named Person's image, never a film poster or a generic page logo. */
export function actorPageImages(html: string, names: string[]): string[] {
  const urls = new Set<string>();
  const visit = (value: unknown, depth = 0) => {
    if (depth > 12 || !value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(item => visit(item, depth + 1)); return; }
    const row = value as Record<string, unknown>;
    const types = Array.isArray(row['@type']) ? row['@type'] : [row['@type']];
    if (types.includes('Person') && typeof row.name === 'string' && names.some(name => catalogNameKey(name) === catalogNameKey(row.name as string))) {
      const images = Array.isArray(row.image) ? row.image : [row.image];
      for (const image of images) {
        const url = typeof image === 'string' ? image : image && typeof image === 'object' ? (image as Record<string, unknown>).url : null;
        if (typeof url === 'string' && isPublicHttpsUrl(url)) urls.add(url);
      }
    }
    Object.values(row).forEach(item => visit(item, depth + 1));
  };
  for (const script of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(script[1])); } catch { /* Malformed markup is not evidence. */ }
  }
  return [...urls].slice(0, 2);
}
