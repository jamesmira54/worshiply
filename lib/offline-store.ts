import { pageAssets, type OfflineSnapshot } from "@/lib/offline";

// The app cache name is shared with public/sw.js.
const APP_CACHE = "worshiply-app";
const DATA_CACHE = "worshiply-data";
const SNAPSHOT = "/api/offline";
const OFFLINE_PAGE = "/offline";
const FIXED_FILES = [
  "/fonts/NotoSans-Regular.ttf",
  "/fonts/NotoSans-Bold.ttf",
  ...Array.from({ length: 66 }, (_, i) => `/bible/kjv/${i + 1}.json`),
];
const REQUEST_TIMEOUT = 60000;
const REFRESH_EVERY = 60000;

export interface OfflineState {
  supported: boolean;
  savedAt: string | null;
  hasLineups: boolean;
  /** Saving or refreshing now; `total` is 0 until the file list is known. */
  progress: { done: number; total: number } | null;
  error: string;
  /** The saved copy has lineups, but this device is signed out and cannot update them. */
  signInNeeded: boolean;
  /** The network is not answering, so screens show the saved copy. */
  usingCopy: boolean;
  /** This page load came from the saved offline page. */
  offlinePage: boolean;
}

export const INITIAL_STATE: OfflineState = {
  supported: false,
  savedAt: null,
  hasLineups: false,
  progress: null,
  error: "",
  signInNeeded: false,
  usingCopy: false,
  offlinePage: false,
};
let state = INITIAL_STATE;
let running: AbortController | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function update(patch: Partial<OfflineState>) {
  const changed = (Object.keys(patch) as (keyof OfflineState)[]).some(
    (key) => state[key] !== patch[key],
  );
  if (!changed) return;
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}
export const getOfflineState = () => state;
export function subscribeOffline(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// Browsers offer these only on HTTPS or localhost. Development builds are left
// out because their scripts change on every edit.
const supported = () =>
  process.env.NODE_ENV === "production" &&
  "caches" in window &&
  "serviceWorker" in navigator &&
  "locks" in navigator;

export async function readSnapshot(): Promise<OfflineSnapshot | null> {
  if (!supported()) return null;
  try {
    const response = await caches.match(SNAPSHOT, { cacheName: DATA_CACHE });
    return response ? ((await response.json()) as OfflineSnapshot) : null;
  } catch {
    return null;
  }
}

/** Records whether the last read reached the server. */
export function setUsingCopy(usingCopy: boolean) {
  update({ usingCopy });
}
export function enterOfflinePage() {
  update({ usingCopy: true, offlinePage: true });
}

async function isSaved() {
  return !!(await caches.match(OFFLINE_PAGE, { cacheName: APP_CACHE }));
}

async function download(url: string, signal: AbortSignal) {
  const timeout = new AbortController();
  const stop = () => timeout.abort();
  const timer = setTimeout(stop, REQUEST_TIMEOUT);
  signal.addEventListener("abort", stop);
  try {
    signal.throwIfAborted();
    const response = await fetch(url, { cache: "no-cache", signal: timeout.signal });
    if (!response.ok || response.redirected) throw new Error(`HTTP ${response.status}`);
    const body = await response.blob();
    return new Response(body, {
      headers: { "Content-Type": response.headers.get("Content-Type") ?? "" },
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

async function downloadFiles(cache: Cache, files: string[], signal: AbortSignal) {
  const missing: string[] = [];
  for (const file of files) if (!(await cache.match(file))) missing.push(file);
  let done = files.length - missing.length;
  update({ progress: { done, total: files.length } });
  const worker = async () => {
    for (let file = missing.pop(); file; file = missing.pop()) {
      await cache.put(file, await download(file, signal));
      update({ progress: { done: ++done, total: files.length } });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

async function saveCopy(signal: AbortSignal) {
  const previous = await readSnapshot();
  const data = await download(SNAPSHOT, signal);
  const snapshot = (await data.clone().json()) as OfflineSnapshot;
  setUsingCopy(false);
  // An expired sign-in must not quietly strip lineups from a prepared device.
  if (previous?.lineups && !snapshot.lineups) {
    update({ signInNeeded: true });
    return;
  }
  const page = await download(OFFLINE_PAGE, signal);
  const assets = pageAssets(await page.clone().text());
  const app = await caches.open(APP_CACHE);
  await downloadFiles(app, [...assets, ...FIXED_FILES], signal);
  signal.throwIfAborted();
  await navigator.serviceWorker.register("/sw.js");
  await (await caches.open(DATA_CACHE)).put(SNAPSHOT, data);
  // Written last: its presence is what marks the copy as complete.
  await app.put(OFFLINE_PAGE, page);
  update({ savedAt: snapshot.savedAt, hasLineups: !!snapshot.lineups, signInNeeded: false });
  for (const request of await app.keys()) {
    const { pathname, search } = new URL(request.url);
    if (pathname.startsWith("/_next/static/") && !assets.includes(pathname + search))
      await app.delete(request);
  }
}

// The lock keeps other tabs from refreshing a copy while this one removes it.
const exclusively = <T>(task: () => Promise<T>) =>
  navigator.locks.request("worshiply-offline", task);

async function run(firstSave: boolean) {
  if (running) return;
  const controller = new AbortController();
  running = controller;
  update({ progress: { done: 0, total: 0 }, error: "" });
  try {
    await exclusively(async () => {
      if (firstSave || (await isSaved())) await saveCopy(controller.signal);
    });
  } catch (error) {
    if (!controller.signal.aborted)
      update({
        error:
          error instanceof Error && error.name === "QuotaExceededError"
            ? "This device does not have enough free storage."
            : "Could not finish saving. Check your connection and try again.",
      });
  } finally {
    if (running === controller) running = null;
    update({ progress: null });
  }
}

export async function saveOffline() {
  // Best effort: asks the browser not to clear the copy when storage runs low.
  void navigator.storage?.persist?.().catch(() => {});
  await run(true);
}

export async function removeOffline() {
  if (!supported()) return;
  clearTimeout(refreshTimer);
  running?.abort();
  await exclusively(async () => {
    await caches.delete(APP_CACHE);
    await caches.delete(DATA_CACHE);
    const registration = await navigator.serviceWorker.getRegistration("/");
    await registration?.unregister();
  });
  update({ savedAt: null, hasLineups: false, signInNeeded: false, error: "" });
}

/** Refreshes an existing copy shortly after a change, folding quick edits together. */
export function refreshSoon() {
  if (!state.savedAt) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => void run(false), 2000);
}

/** Loads the saved state and keeps the copy fresh while the app is open. */
export function startOffline() {
  if (!supported()) return () => {};
  const refreshIfOld = () => {
    const age = Date.now() - Date.parse(state.savedAt ?? "");
    if (state.savedAt && document.visibilityState === "visible" && age > REFRESH_EVERY)
      void run(false);
  };
  const onOnline = () => {
    if (state.savedAt) void run(false);
  };
  void (async () => {
    const snapshot = (await isSaved()) ? await readSnapshot() : null;
    update({
      supported: true,
      savedAt: snapshot?.savedAt ?? null,
      hasLineups: !!snapshot?.lineups,
    });
    refreshIfOld();
  })().catch(() => {});
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", refreshIfOld);
  return () => {
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", refreshIfOld);
  };
}
