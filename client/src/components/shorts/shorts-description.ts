/** Fit actual rendered lines, reserving inline space for the translated suffix. */
export function fitShortDescription(text: string, fits: (prefix: string) => boolean) {
  const characters = Array.from(text);
  let low = 0, high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(characters.slice(0, middle).join(''))) low = middle;
    else high = middle - 1;
  }
  let prefix = characters.slice(0, low).join('').trimEnd();
  if (low < characters.length && !/\s/.test(characters[low]) && low > 0 && !/\s/.test(characters[low - 1])) {
    const boundary = prefix.lastIndexOf(' ');
    if (boundary > 0) prefix = prefix.slice(0, boundary);
  }
  return prefix;
}
