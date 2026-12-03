/** Identical public poster discovery across chat, full dossiers and catalogue jobs. */
export function moviePosterQuery(title: string, year: number | null, alternate?: string | null, attempt = 0) {
  const name = (attempt ? alternate || title : title).replace(/["\r\n]/g, ' ').replace(/\s+/g, ' ').trim();
  return `${attempt ? '"' + name + '"' : name} ${year ?? ''} ${attempt ? 'theatrical film poster' : 'movie official theatrical poster'} -fanart -site:ebay.com -site:etsy.com -site:instagram.com -site:facebook.com`;
}
