// Serves the site unpacked from CKBFS under ./app/. The loader (./index.html) fills the cache.
const CACHE = "embers-ckbfs-site";
const scope = new URL(self.registration.scope);
const appRoot = new URL("app/", scope).pathname;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(appRoot) || event.request.method !== "GET") return;
  event.respondWith(serve(event.request, url));
});

async function serve(request, url) {
  const cache = await caches.open(CACHE);
  const path = url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname;
  const hit = await cache.match(new URL(path, url.origin).href, { ignoreSearch: true });
  if (hit) return hit;
  // Nothing unpacked yet (or the cache was cleared): go back to the loader.
  if (request.mode === "navigate") return Response.redirect(scope.href, 302);
  return new Response("not in the CKBFS archive", { status: 404 });
}
