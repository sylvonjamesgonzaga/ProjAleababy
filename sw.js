'use strict';
/* LoveBooth service worker: opens the site without a connection and shows the streak reminder.
   Site files always come from the network first, so an update is never hidden by an old copy.
   Private photos and anything else from Supabase are never stored here. */
const CACHE = 'lovebooth-shell-2';
const FIXED = ['https://cdn.jsdelivr.net', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('lovebooth-shell-') && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const { request } = event, { origin } = new URL(request.url);
  if (request.method !== 'GET' || request.headers.has('range')) return;
  if (origin === self.location.origin) event.respondWith(networkFirst(request));
  else if (FIXED.includes(origin)) event.respondWith(cacheFirst(request));
});
async function keep(request, response) {
  if (response.ok) { const copy = response.clone(); const cache = await caches.open(CACHE); await cache.put(request, copy).catch(() => {}); }
  return response;
}
async function networkFirst(request) {
  try { return await keep(request, await fetch(request)); }
  catch (error) {
    const saved = await caches.match(request) || (request.mode === 'navigate' && await caches.match(request, { ignoreSearch:true }));
    if (saved) return saved;
    throw error;
  }
}
const cacheFirst = async request => await caches.match(request) || keep(request, await fetch(request));

/* The push is empty on purpose, so nothing about you passes through the push service. */
self.addEventListener('push', event => event.waitUntil(self.registration.showNotification('LoveBooth', {
  body:'No photo strip yet today. Take one to keep your streak going.', icon:'icons/icon-192.png', tag:'lovebooth-streak'
})));
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('./#studio', self.registration.scope).href;
    const [page] = await self.clients.matchAll({ type:'window', includeUncontrolled:true });
    if (!page) return self.clients.openWindow(url);
    await page.focus(); return page.navigate(url).catch(() => self.clients.openWindow(url));
  })());
});
