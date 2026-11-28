(() => {
  const script = document.currentScript;
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const workerURL = new URL(script.dataset.worker, location.origin);
  if (script.dataset.enabled === 'true' && location.origin === script.dataset.origin) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(workerURL.pathname, { scope: '/', updateViaCache: 'none' }).catch(() => {});
    });
  } else {
    // Desactivar el fallback también retira nuestra instalación anterior.
    navigator.serviceWorker.getRegistration('/').then(registration => {
      const worker = registration?.active || registration?.waiting || registration?.installing;
      if (worker?.scriptURL === workerURL.href) registration.unregister();
    }).catch(() => {});
  }
})();
