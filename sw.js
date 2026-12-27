/* sw.js - Service worker: lets Socialbook open offline and load faster.
   - Code (HTML, CSS, JS): network first, so you always get fresh files when online, and the saved copy when offline.
   - Images and fonts: shown instantly from the saved copy, then refreshed in the background.
   - Supabase data, uploads and videos are never saved here: they always go to the network.
   When you release a new version, change VERSION below so everyone gets the new files. */
const VERSION = "v2";
const CACHE = "socialbook-" + VERSION;
const PRECACHE = [
  "./",
  "index.html",
  "login.html",
  "manifest.webmanifest",
  "assets/css/auth.css",
  "assets/css/base.css",
  "assets/css/components.css",
  "assets/css/layout.css",
  "assets/css/mobile.css",
  "assets/css/variables.css",
  "assets/js/account.js",
  "assets/js/api.js",
  "assets/js/app.js",
  "assets/js/auth.js",
  "assets/js/chat.js",
  "assets/js/config.js",
  "assets/js/data.js",
  "assets/js/groups.js",
  "assets/js/icons.js",
  "assets/js/lightbox.js",
  "assets/js/login.js",
  "assets/js/pages.js",
  "assets/js/postops.js",
  "assets/js/social.js",
  "assets/js/stories.js",
  "assets/js/theme.js",
  "assets/images/brand/apple-touch-icon.png",
  "assets/images/brand/icon-192.png",
  "assets/images/brand/icon-512.png",
  "assets/images/brand/logo.svg",
  "assets/images/brand/logo-white.svg",
  "assets/images/avatars/alisha.webp",
  "assets/images/avatars/bill.webp",
  "assets/images/avatars/elon.webp",
  "assets/images/avatars/jeff.webp",
  "assets/images/avatars/jesika.webp",
  "assets/images/avatars/mark.webp",
  "assets/images/avatars/me.webp",
  "assets/images/avatars/meheran.webp",
  "assets/images/avatars/mojib.webp",
  "assets/images/avatars/rony.webp",
  "assets/images/avatars/sazzad.webp",
  "assets/images/shortcuts/shortcut-1.webp",
  "assets/images/shortcuts/shortcut-2.webp",
  "assets/images/shortcuts/shortcut-3.webp",
  "assets/images/shortcuts/shortcut-4.webp",
  "assets/images/stories/story-1.webp",
  "assets/images/stories/story-2.webp",
  "assets/images/stories/story-3.webp",
  "assets/images/stories/story-4.webp",
  "assets/images/stories/story-5.webp"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(PRECACHE.map((u) => c.add(u)))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("socialbook-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The page asks to switch to the new version when the person taps "Reload".
self.addEventListener("message", (e) => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });

async function cacheFirst(req) {
  const c = await caches.open(CACHE), hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") c.put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req) {
  const c = await caches.open(CACHE), hit = await c.match(req);
  const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit || Response.error());
  return hit || net;
}

async function networkFirst(req) {
  const c = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) c.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await c.match(req, { ignoreSearch: req.mode === "navigate" });
    if (hit) return hit;
    if (req.mode === "navigate") return (await c.match("index.html")) || (await c.match("login.html")) || Response.error();
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || req.headers.has("range") || !/^https?:$/.test(url.protocol)) return;
  const same = url.origin === self.location.origin;
  const fontCss = url.hostname === "fonts.googleapis.com", fontFile = url.hostname === "fonts.gstatic.com", lib = url.hostname === "cdn.jsdelivr.net";
  if (!same && !fontCss && !fontFile && !lib) return;                   // Supabase API and storage: always the network
  if (same && /\.(mp4|webm|mov|m4v)$/i.test(url.pathname)) return;      // videos are too big to save
  if (lib || fontFile) return e.respondWith(cacheFirst(req));           // versioned files that never change
  if (fontCss || /\.(png|jpe?g|webp|svg|gif|avif|ico)$/i.test(url.pathname)) return e.respondWith(staleWhileRevalidate(req));
  e.respondWith(networkFirst(req));                                     // html, css, js, manifest
});
