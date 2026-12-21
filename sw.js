// Offline cache: app shell and libraries cache-first, sites.json network-first.
const CACHE = 'dark-sites-v12';
const SHELL = ['./', './index.html', './style.css', './app.js', './skygrid.js', './sites.json', './manifest.webmanifest', './icon.svg',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/suncalc@1.9.0/suncalc.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Astro Library (/library/) and its survey pictures are left to the browser.
  if (u.pathname.includes('/library/') || /alasky|cds\.unistra/.test(u.host)) return;
  // Forecasts are cached by the app itself in localStorage; let them go straight to the network.
  if (/open-meteo|cloudflareinsights|7timer|docs\.google|googleusercontent|postcodes\.io|nominatim|services[\w-]*\.arcgis\.com/.test(u.host)) return;
  const tile = /server\.arcgisonline\.com|tile\.openstreetmap\.org/.test(u.host);
  if (u.pathname.endsWith('sites.json')) {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  // Map tiles and libraries: cache first. The app's own files: network first, so updates show at once.
  const own = u.origin === location.origin;
  const save = r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(tile ? CACHE + '-tiles' : CACHE).then(x => x.put(e.request, c)); } return r; };
  if (own) { e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(save).catch(() => caches.match(e.request))); return; }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(save)));
});
