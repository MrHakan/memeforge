// Offline shell. Local files are served from the cache first and refreshed in
// the background; template and font requests always go to the network.

const CACHE = 'memeforge-v8';

const SHELL = [
  './',
  './index.html',
  './app.webmanifest',
  './css/app.css',
  './data/memegen.json',
  './js/captions.js',
  './js/creative.js',
  './js/flashbang.js',
  './js/fonts.js',
  './js/gif-config.js',
  './js/gif-library.js',
  './js/gif-sources.js',
  './js/gif-tools.js',
  './js/inspector.js',
  './js/main.js',
  './js/media.js',
  './js/palette.js',
  './js/panels.js',
  './js/room.js',
  './js/sources.js',
  './js/store.js',
  './js/studio.js',
  './js/timeline.js',
  './js/util.js',
  './js/wall.js',
  './js/workbench.js',
  './vendor/fabric.min.mjs',
  './vendor/fuse.min.mjs',
  './vendor/gifuct.mjs',
  './vendor/idb-keyval.mjs',
  './vendor/sortable.esm.js',
  './vendor/gif.js',
  './vendor/gif.worker.js',
  './vendor/fonts/anton-latin-400-normal.woff2',
  './vendor/fonts/anton-latin-ext-400-normal.woff2',
  './vendor/fonts/archivo-latin-wght-normal.woff2',
  './vendor/fonts/ibm-plex-mono-latin-400-normal.woff2',
  './vendor/fonts/ibm-plex-mono-latin-500-normal.woff2',
  './vendor/fonts/reddit-mono-latin-wght-normal.woff2',
  './vendor/fonts/reddit-sans-condensed-latin-ext-wght-normal.woff2',
  './vendor/fonts/reddit-sans-condensed-latin-wght-normal.woff2',
  './vendor/fonts/reddit-sans-latin-ext-wght-normal.woff2',
  './vendor/fonts/reddit-sans-latin-wght-normal.woff2',
  './assets/icon.svg',
  './assets/icons.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // Skip the HTTP cache, or a fresh worker can be filled with stale files.
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      // If this fails the old worker, and its complete cache, stay in charge.
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== location.origin) return; // templates, fonts, feeds

  const network = fetch(request);
  event.waitUntil(network.then((res) => {
    if (!res.ok) return undefined;
    const copy = res.clone(); // clone now, before the page reads the body
    return caches.open(CACHE).then((cache) => cache.put(request, copy));
  }).catch(() => {}));

  event.respondWith(
    caches.match(request, { ignoreSearch: request.mode === 'navigate' }).then((hit) => hit || network),
  );
});
