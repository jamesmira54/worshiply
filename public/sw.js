// Registered only on devices where someone chose "Save for offline".
// lib/offline-store.ts fills this cache; song and lineup data is handled by lib/api.ts.
const APP_CACHE = "worshiply-app";
const PATIENCE = 4000;
const SHORT_PATIENCE = 1000;
const LAST_PATIENCE = 30000;
// The addresses components/offline/OfflineApp.tsx can show from the saved copy.
const SAVED_PAGES = /^\/(offline|bible|lineups(\/[^/]+)?|songs(\/(?!new$)[^/]+)?)?$/;
let unreliableUntil = 0;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const saved = (key) => caches.match(key, { cacheName: APP_CACHE, ignoreVary: true });

// Resolves to undefined when the network fails or is too slow to be useful.
async function fromNetwork(network, patience) {
  const unreliable = Date.now() < unreliableUntil;
  const wait = patience ?? (unreliable ? SHORT_PATIENCE : PATIENCE);
  // An answer that comes too late for this page still restores normal patience.
  const answered = network.then(
    (response) => {
      unreliableUntil = 0;
      return response;
    },
    () => undefined,
  );
  let timer;
  const response = await Promise.race([
    answered,
    new Promise((resolve) => (timer = setTimeout(resolve, wait))),
  ]);
  clearTimeout(timer);
  if (!response && !unreliable) unreliableUntil = Date.now() + 60000;
  return response;
}

async function page(request) {
  const network = fetch(request);
  // Sign-in, Users, and editing are not in the copy, so a slow answer beats none.
  const patience = SAVED_PAGES.test(new URL(request.url).pathname) ? undefined : LAST_PATIENCE;
  return (await fromNetwork(network, patience)) ?? (await saved("/offline")) ?? network;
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
