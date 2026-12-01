export function backOrHome(router: { canGoBack: () => boolean; back: () => void; replace: (href: '/home') => void }) {
  if (router.canGoBack()) router.back();
  else router.replace('/home');
}
