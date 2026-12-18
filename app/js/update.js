// Service worker registration and the "new version available" banner.
// A new worker never takes over on its own: it waits until the user taps "Recharger".

export function initUpdates({ banner, reloadButton, onVersion }) {
  if (!('serviceWorker' in navigator)) return;

  let registration = null;
  let reloading = false;

  const showBanner = () => {
    banner.hidden = false;
  };

  const watch = (worker) => {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      // "installed" with an existing controller means an update, not the first install.
      if (worker.state === 'installed' && navigator.serviceWorker.controller) showBanner();
    });
  };

  reloadButton.addEventListener('click', () => {
    const waiting = registration?.waiting;
    if (!waiting) {
      location.reload();
      return;
    }
    reloading = true;
    reloadButton.disabled = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) location.reload();
    else askVersion(onVersion);
  });

  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      registration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) showBanner();
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      // An installed app can stay open for days: look for a new version whenever it comes back.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch(() => {});

  askVersion(onVersion);
}

function askVersion(onVersion) {
  const controller = navigator.serviceWorker.controller;
  if (!controller) return;
  const channel = new MessageChannel();
  channel.port1.onmessage = (event) => {
    if (typeof event.data?.version === 'string') onVersion(event.data.version);
  };
  controller.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
}
