// Offline support for the Perudo PWA.
// - The pages: network first, so updates arrive; the cached copy when offline,
//   when the server fails, or when the network takes too long.
// - What Next.js fetches to change pages without loading them: never kept, and
//   given up on when too slow, so that Next.js loads the whole page instead.
// - Built files (/_next/static) and the style pictures: cache first; their names change with their content.
// - Everything else (icons, manifest): the cached copy, renewed for next time, as their names never change.
// - /api/ (the online game): none of its business, never touched nor kept.

const CACHE = "perudo-v5";
/** The app's pages, all kept, and renewed together. */
const PAGES = ["/", "/jogar", "/estilo", "/online", "/sala"];
/** How long the network may take to answer before the cached page opens instead. */
const PAGE_TIMEOUT_MS = 2000;
/** After giving up on the network, how long saved pages open without waiting for it again. */
const SLOW_NETWORK_MS = 10_000;
/** Files whose name changes with their content, so a cached copy is never old. */
const NAMED_BY_CONTENT = /^\/(_next\/static|styles)\//;
/** Scripts and styles of a build. */
const BUILD_FILES = "/_next/static/chunks/";
/** The server's answers: live, and one of them never ends (the room's events). */
const API = "/api/";

/** Keeping new pages and clearing old files take turns, so one never undoes the other. */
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
 * Keeps new copies of the pages, but only good ones and only after every file
 * they need is kept too: old pages that open beat new ones that don't.
 */
async function keepPages() {
  const cache = await caches.open(CACHE);
  const pages = await Promise.all(
    PAGES.map(async (path) => {
      const response = await fetch(path);
      if (!response.ok) throw new Error(`${path} answered ${response.status}`);
      return { path, response, files: filesOf(await response.clone().text()) };
    }),
  );
  const files = new Set(pages.flatMap((page) => page.files));
  await Promise.all([...files].map(async (file) => (await cache.match(file)) || cache.add(file)));
  await Promise.all(pages.map(({ path, response }) => cache.put(path, response)));
}

/** Drops the scripts and styles of past builds: neither the open page nor the kept ones use them. */
async function clearOldBuilds(openPageUrls) {
  const cache = await caches.open(CACHE);
  const pages = await Promise.all(PAGES.map((path) => cache.match(path)));
  // Without all of them there is no telling what is still in use.
  if (!pages.every(Boolean)) return;
  const texts = await Promise.all(pages.map((page) => page.text()));
  const used = new Set([...openPageUrls, ...texts.flatMap(filesOf)].map((url) => new URL(url, self.location.origin).href));
  const kept = await cache.keys();
  const old = kept.filter(({ url }) => new URL(url).pathname.startsWith(BUILD_FILES) && !used.has(url));
  await Promise.all(old.map((request) => cache.delete(request)));
}

/** When the network was last too slow to wait for. */
let gaveUpAt = -Infinity;

async function openPage(event, path) {
  const cached = await caches.match(path);
  const fromNetwork = fetch(event.request);
  // Goes on after the cached page opens, so the update is there next time.
  event.waitUntil(
    fromNetwork.then((response) => (response.ok ? inTurn(keepPages) : undefined)).catch(() => undefined),
  );
  if (!cached) return fromNetwork;
  // One page leads to another ("/" to "/jogar"): don't make the player wait twice.
  if (Date.now() - gaveUpAt < SLOW_NETWORK_MS) return cached;
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      gaveUpAt = Date.now();
      resolve();
    }, PAGE_TIMEOUT_MS);
  });
  const response = await Promise.race([fromNetwork.catch(() => undefined), timeout]);
  clearTimeout(timer);
  return response && response.status < 500 ? response : cached;
}

/** A change of page without loading it. An error makes Next.js load the page instead. */
function fetchPageData(request) {
  return fetch(request, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) }).catch((error) => {
    if (error.name === "TimeoutError") gaveUpAt = Date.now();
    throw error;
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(inTurn(keepPages));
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
  const urls = event.data.urls.filter((url) => {
    const { origin, pathname, searchParams } = new URL(url, self.location.origin);
    // "_rsc" marks page data (see fetchPageData), which is never kept.
    return origin === self.location.origin && !pathname.startsWith(API) && !searchParams.has("_rsc");
  });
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
  if (url.origin !== self.location.origin || url.pathname.startsWith(API)) return;

  if (request.mode === "navigate") {
    // Other addresses (there are none in the app) go straight to the network.
    if (PAGES.includes(url.pathname)) event.respondWith(openPage(event, url.pathname));
    return;
  }

  // Kept, it could be served to a newer version of the app.
  if (request.headers.has("rsc")) {
    event.respondWith(fetchPageData(request));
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
