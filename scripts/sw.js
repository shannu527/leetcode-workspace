/* global self, caches, fetch, URL, Request */
const cacheName = 'modern-slate-CACHE_VERSION'
const scope = self.registration.scope
const assets = 'PRECACHE_LIST'
const allow = new Set(assets.map(path => new URL(path, scope).href))
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...allow].map(url => new Request(url, { cache: 'reload', credentials: 'omit' })))))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('modern-slate-') && key !== cacheName).map(key => caches.delete(key)),
  )).then(() => self.clients.claim()))
})
self.addEventListener('message', event => {
  if (event.data === 'activate') self.skipWaiting()
})
self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('Authorization')) return
  const url = new URL(request.url)
  if (!url.href.startsWith(scope)) return
  if (request.mode === 'navigate' && (url.pathname === new URL(scope).pathname || url.pathname === new URL('index.html', scope).pathname)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(new URL('index.html', scope))).then(cached => cached || fetch(request)))
  } else if (allow.has(request.url)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(request.url, { ignoreVary: true })).then(cached => cached || fetch(request)))
  }
})
