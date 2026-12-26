/* FinTrack service worker: lets the app open without internet.
 * - Own files: network first (so updates show immediately), cached copy when offline.
 * - CDN libraries and fonts: cached after first load.
 * - Google Apps Script API calls are never cached. */
const VERSION = 'fintrack-v1.4.0';
const CORE = ['./', 'index.html', 'pay.html', 'css/styles.css', 'js/config.js', 'js/app.js', 'js/pdf.js', 'js/tools.js', 'js/personal.js', 'js/extras.js', 'js/work.js', 'js/cards.js', 'assets/me.jpg', 'js/pay.js', 'assets/icon.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(url.hostname) || url.hostname.endsWith('openstreetmap.org') || url.hostname.endsWith('frankfurter.app')) return;

  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: req.mode === 'navigate' })
        .then(m => m || (req.mode === 'navigate' ? caches.match('index.html') : undefined)))
    );
    return;
  }

  e.respondWith(caches.match(req).then(m => m || fetch(req).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  })));
});
