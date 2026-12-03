/* BD Manager mobile : fonctionne hors ligne. Changer VERSION à chaque mise en ligne d'une nouvelle version. */
const VERSION = "bdman-mobile-v1";
const LOCAL = ["./", "index.html", "styles.css", "logic.js", "db.js", "app.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png", "demo.db"];
const CDN = ["https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.11.0/sql-wasm.js",
  "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.11.0/sql-wasm.wasm"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(LOCAL);
    await Promise.all(CDN.map(u => c.add(new Request(u, { mode: "cors" })).catch(() => null)));
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", e => { if (e.data === "skipWaiting") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isStatic = url.hostname === "cdnjs.cloudflare.com" || url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (!sameOrigin && !isStatic) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    if (req.mode === "navigate") {
      // la page : réseau d'abord (pour les mises à jour), cache si hors ligne
      try { const r = await fetch(req); if (r.ok) c.put("index.html", r.clone()); return r; }
      catch (_) { return (await c.match("index.html")) || (await c.match("./")) || Response.error(); }
    }
    const hit = await c.match(req, { ignoreSearch: sameOrigin });
    if (hit) return hit;
    try {
      const r = await fetch(req);
      if (r.ok || r.type === "opaque") c.put(req, r.clone());
      return r;
    } catch (_) { return Response.error(); }
  })());
});
