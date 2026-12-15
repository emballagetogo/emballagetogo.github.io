/* Emballage To Go Library — keeps the app files on the phone so it opens fast on a weak connection.
   index.html: network first (3 s), then the saved copy.  Other app files: saved copy at once, refreshed in the background.
   Supabase data and uploaded files are never cached here. */
const CACHE = "etg-app-v1";
const STATIC = ["./", "index.html", "i18n.js", "wilayas.js", "config.js", "icon.png", "manifest.webmanifest",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(STATIC.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function isAppFile(url){
  if (url.origin === self.location.origin) return true;
  return url.hostname === "cdn.jsdelivr.net" || url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com" || url.hostname === "cdnjs.cloudflare.com";
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (!isAppFile(url)) return;                       // supabase API, storage, maps… go straight to the network
  const isPage = req.mode === "navigate" || (url.origin === self.location.origin && /\/(index\.html)?$/.test(url.pathname));
  if (isPage) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const net = fetch(req).then(r => { if (r.ok) cache.put("index.html", r.clone()); return r; });
      const timeout = new Promise(res => setTimeout(() => res(null), 3000));
      const first = await Promise.race([net.catch(() => null), timeout]);
      if (first) return first;
      const saved = await cache.match("index.html");
      return saved || net;
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(req);
    const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") cache.put(req, r.clone()); return r; }).catch(() => null);
    if (saved) { e.waitUntil(net); return saved; }
    return (await net) || new Response("", { status: 504 });
  })());
});
