const apostrophe = "['\u2018\u2019\u02bb\u02bc`\u00b4]?";
const escape = (value: string) => Array.from(value).map(char => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(apostrophe);

/** One insertion, omission, substitution or adjacent transposition per word.
 * Short words and numbers remain exact to avoid unrelated sequels/results.
 * The generated expression contains no nested/unbounded repetition.
 */
export function fuzzyWordPattern(word: string): string | null {
  word = word.replace(/'/g, '');
  if (!/^\p{L}{4,48}$/u.test(word)) return null;
  const chars = Array.from(word), variants = new Set([escape(word)]);
  for (let index = 0; index < chars.length; index++) {
    const before = escape(chars.slice(0, index).join(''));
    const after = escape(chars.slice(index + 1).join(''));
    variants.add(before + apostrophe + after);
    variants.add(before + apostrophe + '\\p{L}' + apostrophe + after);
    variants.add(before + apostrophe + '\\p{L}' + apostrophe + escape(chars.slice(index).join('')));
    if (index + 1 < chars.length) variants.add(before + apostrophe + escape(chars[index + 1] + chars[index]) + apostrophe + escape(chars.slice(index + 2).join('')));
  }
  variants.add(escape(word) + apostrophe + '\\p{L}');
  return `(?<![\\p{L}\\p{N}])(?:${[...variants].join('|')})(?![\\p{L}\\p{N}])`;
}
