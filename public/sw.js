// Registered only on devices where someone chose "Save for offline".
// lib/offline-store.ts fills this cache; song and lineup data is handled by lib/api.ts.
const APP_CACHE = "worshiply-app";
const PATIENCE = 4000;
const SHORT_PATIENCE = 1000;
let unreliableUntil = 0;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const saved = (key) => caches.match(key, { cacheName: APP_CACHE, ignoreVary: true });

// Resolves to undefined when the network fails or is too slow to be useful.
async function fromNetwork(network) {
  const wait = Date.now() < unreliableUntil ? SHORT_PATIENCE : PATIENCE;
  let timer;
  const response = await Promise.race([
    network.catch(() => undefined),
    new Promise((resolve) => (timer = setTimeout(resolve, wait))),
  ]);
  clearTimeout(timer);
  unreliableUntil = response ? 0 : Date.now() + 60000;
  return response;
}

async function page(request) {
  const network = fetch(request);
  return (await fromNetwork(network)) ?? (await saved("/offline")) ?? network;
}

// Next.js retries a failed in-app navigation as a full page load, which page() answers.
async function inAppNavigation(request) {
  return (await fromNetwork(fetch(request))) ?? Response.error();
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (/^\/(_next\/static|fonts|bible\/kjv)\//.test(url.pathname))
    event.respondWith(saved(request).then((response) => response ?? fetch(request)));
  else if (request.mode === "navigate") event.respondWith(page(request));
  else if (request.headers.has("rsc")) event.respondWith(inAppNavigation(request));
});
