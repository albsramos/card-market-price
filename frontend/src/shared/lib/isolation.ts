/**
 * On a host without isolation headers, the service worker adds them (public/isolation.js), but only to pages loaded
 * after it starts. So the first visit reloads once, unless the user has already begun.
 */
export function reloadWhenIsolated(): void {
  if (window.crossOriginIsolated || !('serviceWorker' in navigator) || navigator.serviceWorker.controller) return;
  navigator.serviceWorker.addEventListener(
    'controllerchange',
    () => {
      if (!navigator.userActivation?.hasBeenActive) window.location.reload();
    },
    { once: true },
  );
}
