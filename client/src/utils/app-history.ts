const KEY = 'moviyNavigationDepth';
export function appHistoryDepth(state: unknown) {
  const value = (state as Record<string, unknown> | null)?.[KEY];
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}
/** Track only entries created inside this app; browser history.length includes external sites. */
export function installAppHistory(history: History) {
  const push = history.pushState, replace = history.replaceState;
  const marked = (data: unknown, depth: number) => ({ ...(data && typeof data === 'object' ? data : {}), [KEY]: depth });
  replace.call(history, marked(history.state, appHistoryDepth(history.state)), '');
  const pushState: History['pushState'] = function (data, unused, url) {
    push.call(history, marked(data, appHistoryDepth(history.state) + 1), unused, url);
  };
  const replaceState: History['replaceState'] = function (data, unused, url) {
    replace.call(history, marked(data, appHistoryDepth(history.state)), unused, url);
  };
  history.pushState = pushState; history.replaceState = replaceState;
  return () => {
    if (history.pushState === pushState) history.pushState = push;
    if (history.replaceState === replaceState) history.replaceState = replace;
  };
}
export function backOrHome(router: { back: () => void; replace: (href: string) => void }) {
  if (typeof window !== 'undefined' && appHistoryDepth(window.history.state) > 0) router.back();
  else router.replace('/home');
}
