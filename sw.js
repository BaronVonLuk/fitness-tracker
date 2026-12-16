// Offline support: serve the app from cache, refresh the cache in the background.
// Bump VERSION when shipping changes so old caches are cleared.
const VERSION = 'v13';
const CACHE = `fitness-${VERSION}`;
const SHARED = 'fitness-shared'; // a file sent from Android's Share menu, waiting for the app to read it
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/db.js', './js/dates.js', './js/ui.js', './js/store.js', './js/seed.js',
  './js/goals.js', './js/progression.js', './js/importer.js', './js/sync.js', './js/xp.js', './js/rest.js', './js/badges.js', './js/micro.js', './js/cardio.js', './js/big.js', './js/renpho.js',
  './js/views/today.js', './js/views/workout.js', './js/views/calendar.js', './js/views/progress.js',
  './js/views/settings.js', './js/views/goalRow.js', './js/views/rewards.js', './js/views/badges.js', './js/views/micro.js', './js/views/cardio.js', './js/views/big.js',
  './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SHARED).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share-weight')) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const file = form.get('file') || form.get('text');
      if (file) await (await caches.open(SHARED)).put('shared-weight', new Response(file));
      return Response.redirect(new URL('./index.html#/big/import', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Network first (always fresh when online), cache if offline or the network takes > 2.5 s.
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const network = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, 2500));
    const first = await Promise.race([network.catch(() => null), timeout]);
    if (first) return first;
    const cached = await cache.match(e.request, { ignoreSearch: true });
    return cached || network;
  }));
});
