type ReturnState = { entry: string; active: string };
export function shortFromHistory(entry: string, state: unknown) {
  const saved = (state as { moviyShorts?: ReturnState } | null)?.moviyShorts;
  return saved?.entry === entry && typeof saved.active === 'string' && /^[a-f0-9]{24}$/.test(saved.active) ? saved.active : entry;
}
export function readShortsReturn(entry: string) {
  return typeof window === 'undefined' ? entry : shortFromHistory(entry, window.history.state);
}
/** Keep this Shorts session on its own history entry without adding back steps. */
export function rememberShortsReturn(entry: string, active: string) {
  if (typeof window === 'undefined' || window.location.pathname !== `/shorts/${entry}` || !/^[a-f0-9]{24}$/.test(active)) return;
  const previous = window.history.state;
  if (previous?.moviyShorts?.entry === entry && previous.moviyShorts.active === active) return;
  window.history.replaceState({ ...previous, moviyShorts: { entry, active } }, '');
}
