import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

type FetchEvent = { request: unknown; respondWith: (answer: Promise<string>) => void };

/** Runs public/sw.js with a server that answers after `latency` ms, or never. */
function startWorker() {
  const handlers: Record<string, (event: FetchEvent) => void> = {};
  const server = { latency: 0 as number | null };
  const context = createContext({
    URL,
    Date,
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (timer: NodeJS.Timeout) => clearTimeout(timer),
    Response: { error: () => "error" },
    caches: { match: async (key: unknown) => (key === "/offline" ? "saved page" : undefined) },
    fetch: () =>
      new Promise((resolve) => {
        if (server.latency !== null) setTimeout(() => resolve("live page"), server.latency);
      }),
    self: {
      location: { origin: "http://app.test" },
      addEventListener: (type: string, handler: (event: FetchEvent) => void) =>
        void (handlers[type] = handler),
    },
  });
  runInContext(readFileSync("public/sw.js", "utf8"), context);
  const open = async (waited: number) => {
    let answer: string | undefined;
    const request = { url: "http://app.test/songs", method: "GET", mode: "navigate", headers: new Headers() };
    handlers.fetch({ request, respondWith: (reply) => void reply.then((page) => (answer = page)) });
    for (let ms = 0; ms < waited; ms += 100) {
      mock.timers.tick(100);
      await new Promise((resolve) => setImmediate(resolve));
    }
    return answer;
  };
  return { server, open };
}

test("one slow answer does not make a usable server look offline", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const { server, open } = startWorker();
    server.latency = 5000;
    assert.equal(await open(4200), "saved page");
    server.latency = 1500;
    await open(1700);
    for (let i = 0; i < 3; i++) assert.equal(await open(1700), "live page");
  } finally {
    mock.timers.reset();
  }
});

test("a server that never answers falls back after 4 seconds, then sooner", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const { server, open } = startWorker();
    server.latency = null;
    assert.equal(await open(4200), "saved page");
    // Full patience returns after a minute, even while pages keep failing.
    for (let i = 0; i < 40; i++) assert.equal(await open(1200), "saved page");
    mock.timers.tick(15000);
    assert.equal(await open(1200), undefined);
  } finally {
    mock.timers.reset();
  }
});
