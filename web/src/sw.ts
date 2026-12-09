/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

declare const self: ServiceWorkerGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

/**
 * Cache da API por `VITE_API_URL` (P2).
 *
 * Era `url.hostname.endsWith('.onrender.com')` cravado no código: mudar de provedor,
 * ou rodar contra outro backend, desligava o cache em silêncio e o app ficava sem
 * nada offline sem ninguém perceber. Agora o host sai da mesma variável que o cliente
 * HTTP usa, com o host antigo como rede de segurança para quem ainda está lá.
 */
const API_HOST = (() => {
  try {
    return new URL(import.meta.env.VITE_API_URL ?? 'http://localhost:3333').hostname;
  } catch {
    return 'localhost';
  }
})();

registerRoute(
  ({ url }) => url.hostname === API_HOST || url.hostname.endsWith('.onrender.com'),
  new NetworkFirst({
    cacheName: 'api-cache',
    networkTimeoutSeconds: 5,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 86_400 }),
    ],
  }),
);

// autoUpdate do vite-plugin-pwa
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

// ── Push ───────────────────────────────────────────────────────────────────

type PushPayload = { title?: string; body?: string; url?: string };

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let title = 'Weekly';
  let body = '';
  let url = '/';
  try {
    const data = event.data.json() as PushPayload;
    title = data.title ?? title;
    body = data.body ?? body;
    // N4: o job manda `/dia/<data>`. Payload antigo, sem o campo, continua abrindo a raiz.
    if (typeof data.url === 'string' && data.url.startsWith('/')) url = data.url;
  } catch {
    body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'weekly-reminder',
      renotify: true,
      data: { url },
    }),
  );
});

// ── Clique na notificação: vai para a OCORRÊNCIA, não para a raiz ──────────

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | undefined)?.url ?? '/';

  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if (!('focus' in client)) continue;
      const win = client as WindowClient;
      // Focar sem navegar era o bug: tocar em "Academia, quinta 7h" trazia o app para
      // frente na semana atual, no dia de hoje. `navigate` leva ao dia certo.
      await win.focus();
      if (win.url.endsWith(url)) return;
      await win.navigate(url).catch(() => {});
      return;
    }
    await self.clients.openWindow(url);
  })());
});
