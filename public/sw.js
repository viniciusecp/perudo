// Offline support for the Perudo PWA.
// - The page: network first, so updates arrive; the cached copy when offline,
//   when the server fails, or when the network takes too long.
// - Built files (/_next/static) and the style pictures: cache first; their names change with their content.
// - Everything else (icons, manifest): the cached copy, renewed for next time, as their names never change.

const CACHE = "perudo-v3";
/** How long the network may take to answer before the cached page opens instead. */
const PAGE_TIMEOUT_MS = 2000;
/** Files whose name changes with their content, so a cached copy is never old. */
const NAMED_BY_CONTENT = /^\/(_next\/static|styles)\//;
/** Scripts and styles of a build. */
const BUILD_FILES = "/_next/static/chunks/";

/** Keeping a new page and clearing old files take turns, so one never undoes the other. */
let lastTask = Promise.resolve();
function inTurn(task) {
  const result = lastTask.then(task);
  lastTask = result.catch(() => undefined);
  return result;
}

/** The built files a page asks for. */
function filesOf(html) {
  return [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((match) => match[1]);
}

/**
 * Keeps a new copy of the page, but only a good one and only after every file
 * it needs is kept too: an old page that opens beats a new one that doesn't.
 */
async function keepPage(response) {
  if (!response.ok) throw new Error(`Page answered ${response.status}`);
  const cache = await caches.open(CACHE);
  const files = new Set(filesOf(await response.clone().text()));
  await Promise.all([...files].map(async (file) => (await cache.match(file)) || cache.add(file)));
  await cache.put("/", response);
}

/** Drops the scripts and styles of past builds: neither the open page nor the kept one uses them. */
async function clearOldBuilds(openPageUrls) {
  const cache = await caches.open(CACHE);
  const page = await cache.match("/");
  if (!page) return;
  const used = new Set([...openPageUrls, ...filesOf(await page.text())].map((url) => new URL(url, self.location.origin).href));
  const kept = await cache.keys();
  const old = kept.filter(({ url }) => new URL(url).pathname.startsWith(BUILD_FILES) && !used.has(url));
  await Promise.all(old.map((request) => cache.delete(request)));
}

async function openPage(event) {
  const cached = await caches.match("/");
  const fromNetwork = fetch(event.request);
  // Goes on after the cached page opens, so the update is there next time.
  event.waitUntil(
    fromNetwork
      .then((response) => {
        const copy = response.clone();
        return inTurn(() => keepPage(copy));
      })
      .catch(() => undefined),
  );
  if (!cached) return fromNetwork;
  const timeout = new Promise((resolve) => setTimeout(resolve, PAGE_TIMEOUT_MS));
  const response = await Promise.race([fromNetwork.catch(() => undefined), timeout]);
  return response && response.status < 500 ? response : cached;
}

self.addEventListener("install", (event) => {
  event.waitUntil(fetch("/").then((response) => inTurn(() => keepPage(response))));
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
    caches
      .open(CACHE)
      .then((cache) => Promise.all(urls.map((url) => cache.add(url).catch(() => undefined))))
      .then(() => inTurn(() => clearOldBuilds(urls))),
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

  const fromNetwork = () =>
    fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
      }
      return response;
    });
  const answer = caches.match(request).then((cached) => {
    if (!cached) return fromNetwork();
    if (!NAMED_BY_CONTENT.test(url.pathname)) event.waitUntil(fromNetwork().catch(() => undefined));
    return cached;
  });
  event.respondWith(answer);
});
