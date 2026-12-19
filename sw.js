/* Klar! German A1 – offline support.
   The page and icons are stored on install; audio bundles are stored the first time they play
   or when the learner taps "Download audio for offline use". */
const VERSION = "0ae95ccec8";
const CORE = "klar-core-" + VERSION;
const AUDIO = "klar-audio-v1";          // kept across versions; bundles are replaced when their size changes
const FONTS = "klar-fonts-v1";
const CORE_FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];

// Audio files are named like ch1-1a2b3c4d.mp3: keep only the newest file of each chapter.
async function dropOld(cache, path) {
  const file = path.split("/").pop(), prefix = file.replace(/-[0-9a-f]{8}\.mp3$/, "-");
  for (const k of await cache.keys()) {
    const f = new URL(k.url).pathname.split("/").pop();
    if (f !== file && f.startsWith(prefix)) await cache.delete(k);
  }
}

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(CORE_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith("klar-core-") && k !== CORE).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Google Fonts: use the stored copy, refresh in the background.
  if (url.host === "fonts.googleapis.com" || url.host === "fonts.gstatic.com") {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (url.origin !== location.origin) return;

  // Audio bundles: stored copy first.
  if (url.pathname.includes("/audio/")) {
    e.respondWith(caches.open(AUDIO).then(async c => {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) { await c.put(url.pathname, r.clone()); await dropOld(c, url.pathname); }
      return r;
    }));
    return;
  }

  // The page: newest version when online, stored copy when offline.
  if (req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html")) {
    e.respondWith(fetch(req).then(r => {
      const copy = r.clone();
      caches.open(CORE).then(c => c.put("./index.html", copy));
      return r;
    }).catch(() => caches.match("./index.html")));
    return;
  }

  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});
