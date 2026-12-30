import test, { mock } from "node:test";
import assert from "node:assert/strict";

const LINEUP = { id: "lineup-1", month: "2026-02", updatedAt: "", sundays: [] };
const server = {
  title: "First title",
  failing: "",
  requests: [] as string[],
  /** Set to hold a request until released. */
  hold: null as { url: string; until: Promise<void> } | null,
};
const stores = new Map<string, Map<string, Response>>();
const pathOf = (key: string | { url: string }) =>
  typeof key === "string" ? key : new URL(key.url).pathname;

function openCache(name: string) {
  const entries = stores.get(name) ?? new Map<string, Response>();
  stores.set(name, entries);
  return {
    match: async (key: string) => entries.get(key)?.clone(),
    put: async (key: string, value: Response) => void entries.set(key, value),
    keys: async () => [...entries.keys()].map((key) => ({ url: `http://app.test${key}` })),
    delete: async (key: { url: string }) => entries.delete(pathOf(key)),
  };
}
async function answer(url: string) {
  server.requests.push(url);
  const title = server.title;
  if (server.hold?.url === url) await server.hold.until;
  if (server.failing === url) return new Response("", { status: 500 });
  if (url === "/api/offline")
    return Response.json({ savedAt: new Date().toISOString(), songs: [{ title }], lineups: [LINEUP] });
  const script = `/_next/static/page${url.replaceAll("/", "_")}.js`;
  return new Response(`<script src="${script}"></script><script src="/_next/static/shared.js"></script>`);
}
const channels = new Set<{ onmessage?: (event: { data: number }) => void }>();
let queue: Promise<unknown> = Promise.resolve();
const fakes = {
  window: globalThis,
  caches: {
    open: async (name: string) => openCache(name),
    match: async (key: string, { cacheName }: { cacheName: string }) =>
      stores.get(cacheName)?.get(key)?.clone(),
    delete: async (name: string) => stores.delete(name),
  },
  navigator: {
    serviceWorker: { register: async () => {}, getRegistration: async () => undefined },
    locks: {
      request: (_name: string, task: () => Promise<unknown>) => (queue = queue.then(task, task)),
    },
  },
  fetch: answer,
  document: { addEventListener() {}, removeEventListener() {}, visibilityState: "visible" },
  addEventListener() {},
  removeEventListener() {},
  BroadcastChannel: class {
    onmessage?: (event: { data: number }) => void;
    constructor() {
      channels.add(this);
    }
    postMessage(data: number) {
      for (const other of channels) if (other !== this) other.onmessage?.({ data });
    }
    close() {
      channels.delete(this);
    }
  },
};
for (const [key, value] of Object.entries(fakes))
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
Object.assign(process.env, { NODE_ENV: "production" });

const load = () => import("../lib/offline-store");
const savedTitle = async () =>
  (await stores.get("worshiply-data")?.get("/api/offline")?.clone().json())?.songs[0].title;
const settle = async () => {
  for (let i = 0; i < 400; i++) await new Promise((resolve) => setImmediate(resolve));
};
function holdRequest(url: string) {
  let release = () => {};
  server.hold = { url, until: new Promise((resolve) => (release = resolve)) };
  return () => {
    server.hold = null;
    release();
  };
}

test("a failed download ends the save and leaves it ready to retry", async () => {
  const store = await load();
  server.failing = "/bible/kjv/40.json";
  await store.saveOffline();
  await settle();
  assert.equal(store.getOfflineState().progress, null);
  assert.match(store.getOfflineState().error, /try again/);
  assert.equal(store.getOfflineState().savedAt, null);
  server.failing = "";
  await store.saveOffline();
  assert.equal(store.getOfflineState().error, "");
  assert.ok(store.getOfflineState().savedAt);
});

test("the copy includes every offline page's own script, and refreshing keeps them", async () => {
  const store = await load();
  await store.saveOffline();
  const files = [...stores.get("worshiply-app")!.keys()];
  for (const page of ["_offline", "_songs", "_songs_-", "_bible", "_lineups", "_lineups_-"])
    assert.ok(files.includes(`/_next/static/page${page}.js`), page);
  assert.equal(files.filter((file) => file.startsWith("/bible/kjv/")).length, 66);
});

test("a change made during a refresh is saved by a second refresh", async () => {
  const store = await load();
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const release = holdRequest("/api/offline");
    const refresh = store.saveOffline();
    await settle();
    server.title = "Edited title";
    store.refreshSoon();
    mock.timers.tick(2000);
    release();
    await refresh;
    assert.equal(await savedTitle(), "First title");
    mock.timers.tick(2000);
    await settle();
    assert.equal(await savedTitle(), "Edited title");
  } finally {
    mock.timers.reset();
  }
});

test("removing the copy does not wait for a refresh holding the lock", async () => {
  const store = await load();
  let finish = () => {};
  void navigator.locks.request("worshiply-offline", () => new Promise<void>((r) => (finish = r)));
  const removal = store.removeOffline();
  await settle();
  assert.equal(stores.size, 0);
  finish();
  await removal;
  assert.equal(store.getOfflineState().savedAt, null);
});

test("a refresh does not bring back a copy another tab removed", async () => {
  const store = await load();
  await store.saveOffline();
  const release = holdRequest("/api/offline");
  const refresh = store.saveOffline();
  await settle();
  stores.clear();
  release();
  await refresh;
  assert.equal(stores.has("worshiply-data"), false);
  assert.equal(store.getOfflineState().savedAt, null);
});

test("a first save stops, and leaves nothing behind, when another tab signs out", async () => {
  const store = await load();
  await store.removeOffline();
  const stop = store.startOffline();
  try {
    // One of the last requests, so the save has already written most files.
    const release = holdRequest("/bible/kjv/1.json");
    const save = store.saveOffline();
    await settle();
    assert.ok(stores.get("worshiply-app")?.size);
    // The other tab sends its message, deletes the copy, and is closed.
    new BroadcastChannel("worshiply-offline").postMessage(Date.now());
    stores.clear();
    release();
    await save;
    assert.equal(stores.size, 0);
    assert.equal(store.getOfflineState().savedAt, null);
    assert.equal(store.getOfflineState().progress, null);
    assert.equal(store.getOfflineState().error, "");
  } finally {
    stop();
  }
});

test("another tab's removal is noticed, but an old message spares a newer copy", async () => {
  const store = await load();
  const stop = store.startOffline();
  const otherTab = new BroadcastChannel("worshiply-offline");
  try {
    await store.saveOffline();
    // Heard late: the copy was removed and saved again since.
    const release = holdRequest("/api/offline");
    const refresh = store.saveOffline();
    await settle();
    otherTab.postMessage(Date.now() - 60000);
    release();
    await refresh;
    assert.ok(await savedTitle());
    assert.ok(store.getOfflineState().savedAt);
    stores.clear();
    otherTab.postMessage(Date.now());
    await settle();
    assert.equal(store.getOfflineState().savedAt, null);
  } finally {
    otherTab.close();
    stop();
  }
});

test("removing the copy tells other tabs once it is gone", async () => {
  const store = await load();
  const stop = store.startOffline();
  const otherTab = new BroadcastChannel("worshiply-offline");
  const savedWhenTold: boolean[] = [];
  otherTab.onmessage = () => void savedWhenTold.push(stores.has("worshiply-app"));
  try {
    await store.saveOffline();
    await store.removeOffline();
    assert.deepEqual(savedWhenTold, [true, false]);
  } finally {
    otherTab.close();
    stop();
  }
});

test("reaching the server again still says the page shows the copy", async () => {
  const store = await load();
  store.showingCopy();
  store.serverReached();
  assert.equal(store.getOfflineState().usingCopy, false);
  assert.equal(store.getOfflineState().copyShown, true);
  store.pageChanged();
  assert.equal(store.getOfflineState().copyShown, false);
});
