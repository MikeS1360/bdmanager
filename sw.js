// Company: Keyes Belgium
// Offline: the whole app is stored at once. Change VERSION each time a file changes.
const VERSION = "bdman-v17-2";
const THEMES = { steampunk: ["dial.webp", "steel.jpg", "steel2.jpg"], neotokyo: [], grimoire: ["dial.webp", "leather.jpg", "leather2.jpg"], atomique: ["dial.webp"] };
const FONTS = ["NewRocker-Regular", "BDManGear-Regular", "BDManGear-Bold", "NeoTitle", "Neo-Regular", "Neo-Bold", "RuneTitle", "Rune-Regular", "Rune-Bold",
  "AtomTitle", "Atom-Regular", "Atom-Bold"];
const FILES = ["./", "mobile.css", "calc.js", "titles.js", "library.js", "store.js", "sql/sql-wasm.js", "sql/sql-wasm.wasm", "mobile.js", "manifest.webmanifest", "demo.json", "icons/icon-192.png", "icons/icon-512.png",
  "icons/icon-maskable-512.png", "icons/apple-touch-icon.png", ...FONTS.map(f => `fonts/${f}.woff2`),
  ...Object.entries(THEMES).flatMap(([t, more]) => ["bg.jpg", "digits.webp", "logo.webp", "bulb0.webp", "bulb1.webp", ...more].map(f => `themes/${t}/${f}`))];

self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.addAll(FILES.map(f => new Request(f, { cache: "reload" })));     // all or nothing: never two versions mixed
  await self.skipWaiting();
})()));

self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSION && k !== "inbox") await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (e.request.method === "POST" && url.pathname.endsWith("/recevoir")) {
    e.respondWith((async () => {
      const f = (await e.request.formData()).get("file");
      if (f) await (await caches.open("inbox")).put("file", new Response(f));
      return Response.redirect("./?recu=1#qg", 303);
    })());
    return;
  }
  if (e.request.method !== "GET") return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    return (await c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true })) || fetch(e.request);
  })());
});
