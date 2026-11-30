/* Go Fish Online service worker.
   - The page itself is always fetched from the network first (revalidated, never served from the 10-minute GitHub Pages cache),
     so a new version shows up on the next open and the version check between players keeps working. The cached copy is only an offline fallback.
   - PeerJS, Three.js and the fonts are cached so the app opens fast.
   - Game traffic (WebRTC and the PeerJS broker) never goes through here.
   You normally never need to edit this file when the game's VERSION changes. */
const SHELL = 'gofish-shell-v1', LIBS = 'gofish-libs-v1', FONTS = 'gofish-fonts-v1';
const KEEP = [SHELL, LIBS, FONTS];
const LIB_URLS = [
  'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'
];
const SHELL_FILES = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    await Promise.allSettled(SHELL_FILES.map(u => shell.add(new Request(u, { cache: 'reload' }))));
    const libs = await caches.open(LIBS);
    await Promise.allSettled(LIB_URLS.map(async u => { await libs.put(u, await fetch(new Request(u, { mode: 'no-cors' }))); }));
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const storable = r => r && (r.ok || r.type === 'opaque');

async function networkFirst(req) {
  const key = new URL(req.url); key.search = ''; key.hash = '';
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
    if (res.ok) cache.put(key.href, res.clone());
    if (res.redirected) return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });   // browsers refuse redirected responses for page loads
    return res;
  } catch (err) {
    return (await cache.match(key.href)) || (await cache.match('./')) || Response.error();
  }
}
async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (storable(res)) cache.put(req, res.clone());
  return res;
}
async function staleWhileRevalidate(e, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(e.request);
  const net = fetch(e.request).then(res => { if (storable(res)) cache.put(e.request, res.clone()); return res; }).catch(() => null);
  if (hit) { e.waitUntil(net); return hit; }
  return (await net) || Response.error();
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req));
  if (LIB_URLS.includes(req.url)) return e.respondWith(cacheFirst(req, LIBS));
  if (url.hostname === 'fonts.googleapis.com') return e.respondWith(staleWhileRevalidate(e, FONTS));
  if (url.hostname === 'fonts.gstatic.com') return e.respondWith(cacheFirst(req, FONTS));
  if (url.origin === location.origin) return e.respondWith(staleWhileRevalidate(e, SHELL));
  // everything else (PeerJS broker, default music, ...) goes straight to the network
});
