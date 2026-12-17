// FORAGE service worker: keeps the app shell only, so an installed app opens offline and says "No connection" itself.
// It never touches /api, a write (non-GET) or another site: kitchen data is always live, never a stale copy.
// shortcut: built files are kept as they are first fetched through the worker, so the app opens offline from the second
// visit on, not the first; precache them from /index.html if first-visit offline ever matters.
// shortcut: each deploy adds its hashed /assets to this cache and nothing prunes them until CACHE is bumped; fine for a
// shell this small, bump the version in the name if it ever grows.
const CACHE = "forage-shell-v1";
const SHELL = "/index.html";

function keep(request, response) {
  if (!response.ok) return Promise.resolve(response);
  const copy = response.clone();
  return caches.open(CACHE).then((cache) => cache.put(request, copy)).then(() => response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([SHELL])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("forage-shell-") && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return;
  if (url.pathname === "/check") return; // the old test page is its own document, not the app shell

  if (request.mode === "navigate") {
    // every address is the same single page: serve the network's, remember it, fall back to the remembered one offline
    event.respondWith(fetch(request).then((response) => keep(SHELL, response)).catch(() => caches.match(SHELL)));
  } else if (url.pathname.startsWith("/assets/")) {
    // built files carry a content hash in their name, so a kept copy is never stale
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((response) => keep(request, response))));
  }
});
