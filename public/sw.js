// Offline support for the Perudo PWA.
// - The page: network first, so updates arrive; the cached copy when offline,
//   when the server fails, or when the network takes too long.
// - Built files (/_next/static, fonts, icons): cache first; their names change on every build.

const CACHE = "perudo-v2";
/** How long the network may take to answer before the cached page opens instead. */
const PAGE_TIMEOUT_MS = 2000;

/**
 * Keeps a new copy of the page, but only a good one and only after every file
 * it needs is kept too: an old page that opens beats a new one that doesn't.
 */
async function keepPage(response) {
  if (!response.ok) throw new Error(`Page answered ${response.status}`);
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const files = new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((match) => match[1]));
  await Promise.all([...files].map(async (file) => (await cache.match(file)) || cache.add(file)));
  await cache.put("/", response);
}

async function openPage(event) {
  const cached = await caches.match("/");
  const fromNetwork = fetch(event.request);
  // Goes on after the cached page opens, so the update is there next time.
  event.waitUntil(fromNetwork.then((response) => keepPage(response.clone())).catch(() => undefined));
  if (!cached) return fromNetwork;
  const timeout = new Promise((resolve) => setTimeout(resolve, PAGE_TIMEOUT_MS));
  const response = await Promise.race([fromNetwork.catch(() => undefined), timeout]);
  return response && response.status < 500 ? response : cached;
}

self.addEventListener("install", (event) => {
  event.waitUntil(fetch("/").then(keepPage));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// The page sends the files it loaded before this worker was in control.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "cache-urls" || !Array.isArray(event.data.urls)) return;
  const urls = event.data.urls.filter((url) => new URL(url, self.location.origin).origin === self.location.origin);
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.all(urls.map((url) => cache.add(url).catch(() => undefined)))),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Other addresses (there are none in the app) go straight to the network.
    if (url.pathname === "/") event.respondWith(openPage(event));
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
