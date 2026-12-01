// sw.js — Ramp Mode service worker (scope /ramp/). Caches only the Ramp Mode shell so the capture page opens with no signal.
// Network-first (fresh when online), cache fallback when offline. It never touches /api, other pages, or cross-origin requests.
const CACHE = "pilotlog-ramp-shell-v2";
const SHELL = ["/ramp/", "/ramp/ramp.css", "/ramp/js/app.js", "/ramp/js/outbox.js", "/ramp/js/canonical.js", "/ramp/manifest.webmanifest", "/ramp/icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("pilotlog-ramp-shell-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || !SHELL.includes(url.pathname)) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); }
    return res;
  }).catch(() => caches.match(url.pathname)));
});
