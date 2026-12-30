import test, { beforeEach, mock } from "node:test";
import assert from "node:assert/strict";

const SONG = { id: "1", slug: "saved-song", title: "Saved song", artist: "", updatedAt: "" };
const snapshot = { savedAt: "2026-02-01T00:00:00.000Z", songs: [SONG], lineups: null };
/** The server answers after `latency` ms, never (null), or drops the connection. */
const server = { latency: 0 as number | null, down: false };
const fakes = {
  window: globalThis,
  caches: { match: async () => Response.json(snapshot) },
  navigator: { serviceWorker: {}, locks: {} },
  fetch: (url: string, init?: RequestInit) =>
    new Promise((resolve, reject) => {
      if (server.down) return reject(new TypeError("Failed to fetch"));
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      if (server.latency !== null)
        setTimeout(() => resolve(Response.json({ from: "server", url })), server.latency);
    }),
};
for (const [key, value] of Object.entries(fakes))
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
Object.assign(process.env, { NODE_ENV: "production" });

const load = async () => ({
  ...(await import("../lib/api")),
  ...(await import("../lib/offline-store")),
});
/** Reads `url` for `waited` ms of fake time, leaving the page after `leaveAt` ms if given. */
async function read(url: string, waited: number, leaveAt?: number, live?: boolean) {
  const leaving = new AbortController();
  const { api } = await load();
  let result: { data?: Record<string, unknown>; error?: string } = {};
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    void api<Record<string, unknown>>(url, { signal: leaving.signal, live }).then(
      (data) => (result = { data }),
      (error) => (result = { error: error.message }),
    );
    for (let ms = 0; ms < waited; ms += 100) {
      await new Promise((resolve) => setImmediate(resolve));
      if (ms === leaveAt) leaving.abort();
      mock.timers.tick(100);
    }
    await new Promise((resolve) => setImmediate(resolve));
    return result;
  } finally {
    mock.timers.reset();
  }
}
beforeEach(async () => {
  Object.assign(server, { latency: 0, down: false });
  await read("/api/songs", 200);
  (await load()).pageChanged();
});

test("a slow read of something saved is answered from the copy", async () => {
  server.latency = null;
  const { data } = await read("/api/songs/saved-song", 5000);
  assert.equal((data?.song as typeof SONG).title, "Saved song");
  assert.equal((await load()).getOfflineState().usingCopy, true);
});

for (const url of ["/api/songs/new-song", "/api/lineups", "/api/users"])
  test(`a slow read of ${url}, which the copy lacks, waits for the server`, async () => {
    server.latency = 5000;
    const { data } = await read(url, 6000);
    assert.equal(data?.from, "server");
    const { usingCopy, copyShown } = (await load()).getOfflineState();
    assert.deepEqual({ usingCopy, copyShown }, { usingCopy: false, copyShown: false });
  });

test("the song editor's live read waits for the server even when the copy has the song", async () => {
  server.latency = 5000;
  (await load()).showingCopy();
  const { data } = await read("/api/songs/saved-song", 6000, undefined, true);
  assert.equal(data?.from, "server");
  assert.equal((await load()).getOfflineState().usingCopy, false);
  server.down = true;
  const { error } = await read("/api/songs/saved-song", 200, undefined, true);
  assert.match(error!, /Could not reach Worshiply/);
});

test("without a connection, something the copy lacks is explained at once", async () => {
  server.down = true;
  assert.match((await read("/api/songs/new-song", 200)).error!, /not in the copy/);
  assert.equal((await load()).getOfflineState().usingCopy, true);
  assert.match((await read("/api/users", 200)).error!, /Could not reach Worshiply/);
});

test("a server that never answers ends in the copy's explanation", async () => {
  server.latency = null;
  assert.deepEqual(await read("/api/songs/new-song", 30000), {});
  assert.match((await read("/api/songs/new-song", 36000)).error!, /not in the copy/);
});

test("leaving the page while waiting does not turn the offline notice on", async () => {
  server.latency = null;
  assert.match((await read("/api/songs/new-song", 6000, 5000)).error!, /aborted/);
  assert.equal((await load()).getOfflineState().usingCopy, false);
});
