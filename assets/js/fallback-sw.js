// Solo cambia de sitio durante una navegación; nunca reenvía votos ni formularios.
const ENABLED = {{ if site.Params.hosting.enableFallback }}true{{ else }}false{{ end }};
const BACKUP = {{ site.Params.hosting.backupOrigin | jsonify | safeJS }};
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (!ENABLED || request.method !== 'GET' || request.mode !== 'navigate' ||
      url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith((async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(request, { signal: controller.signal });
      if (![403, 451].includes(response.status) && response.status < 500) return response;
    } catch {
      // Un fallo de red o un bloqueo puede impedir llegar al hosting principal.
    } finally { clearTimeout(timer); }
    const fallback = new URL(BACKUP);
    if (fallback.protocol !== 'https:' || fallback.origin === url.origin) return Response.error();
    fallback.pathname = url.pathname;
    // No enviamos parámetros de consulta al otro proveedor.
    return Response.redirect(fallback.href, 302);
  })());
});
