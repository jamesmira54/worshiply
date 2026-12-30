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
const REFRESH_DELAY = 2000;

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
  /** Something on the current page came from the saved copy. */
  copyShown: boolean;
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
  copyShown: false,
  offlinePage: false,
};
let state = INITIAL_STATE;
let running: AbortController | null = null;
let runStarted = 0;
let refreshAgain = false;
// Tells other tabs when the copy was removed, so a save under way there stops.
let removals: BroadcastChannel | undefined;
const announceRemoval = () => removals?.postMessage(Date.now());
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

export function showingCopy() {
  update({ usingCopy: true, copyShown: true });
}
/** The server answered. What is on screen may still be the copy until a reload. */
export function serverReached() {
  update({ usingCopy: false });
}
/** A different page is showing; its own reads decide whether it uses the copy. */
export function pageChanged() {
  update({ copyShown: false });
}
export function enterOfflinePage() {
  update({ usingCopy: true, offlinePage: true });
}

function forgetCopy() {
  update({ savedAt: null, hasLineups: false, signInNeeded: false, error: "" });
}

const deleteCopy = () =>
  Promise.all([caches.delete(DATA_CACHE), caches.delete(APP_CACHE)]);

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
  const failures: unknown[] = [];
  const worker = async () => {
    for (let file = missing.pop(); file && !failures.length; file = missing.pop()) {
      try {
        await cache.put(file, await download(file, signal));
        update({ progress: { done: ++done, total: files.length } });
      } catch (error) {
        failures.push(error);
      }
    }
  };
  // Every worker finishes before a failure is reported, so none can touch the
  // progress afterwards.
  await Promise.all(Array.from({ length: 6 }, worker));
  if (failures.length) throw failures[0];
}

// Each page has a script of its own that /offline does not name. Without it, a
// page that arrives over a weak connection could not start. The song and lineup
// addresses need not exist: those pages load their data in the browser.
async function pageScripts(signedIn: boolean, signal: AbortSignal) {
  const pages = ["/songs", "/songs/-", "/bible", ...(signedIn ? ["/lineups", "/lineups/-"] : [])];
  const html = await Promise.all(
    pages.map(async (page) => (await download(page, signal)).text()),
  );
  return html.flatMap(pageAssets);
}

async function saveCopy(signal: AbortSignal) {
  const wasSaved = await isSaved();
  const previous = await readSnapshot();
  const data = await download(SNAPSHOT, signal);
  const snapshot = (await data.clone().json()) as OfflineSnapshot;
  serverReached();
  // An expired sign-in must not quietly strip lineups from a prepared device.
  if (previous?.lineups && !snapshot.lineups) {
    update({ signInNeeded: true });
    return;
  }
  const page = await download(OFFLINE_PAGE, signal);
  const assets = [
    ...new Set([
      ...pageAssets(await page.clone().text()),
      ...(await pageScripts(!!snapshot.lineups, signal)),
    ]),
  ];
  const app = await caches.open(APP_CACHE);
  await downloadFiles(app, [...assets, ...FIXED_FILES], signal);
  signal.throwIfAborted();
  // Another tab signed out or removed the copy while this one was refreshing it.
  if (wasSaved && !(await isSaved())) return forgetCopy();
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

// The lock keeps two tabs from writing or removing the copy at the same time.
const exclusively = <T>(task: () => Promise<T>) =>
  navigator.locks.request("worshiply-offline", task);

async function run(firstSave: boolean) {
  if (running) return;
  const controller = new AbortController();
  running = controller;
  runStarted = Date.now();
  update({ progress: { done: 0, total: 0 }, error: "" });
  try {
    await exclusively(async () => {
      try {
        if (firstSave || (await isSaved())) await saveCopy(controller.signal);
        else forgetCopy();
        controller.signal.throwIfAborted();
      } catch (error) {
        // The copy was removed here or in another tab. Whatever this save wrote
        // goes too, even if the tab that removed it has since closed.
        if (controller.signal.aborted) {
          await deleteCopy();
          forgetCopy();
        }
        throw error;
      }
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
    running = null;
    update({ progress: null });
    if (refreshAgain) {
      refreshAgain = false;
      refreshSoon();
    }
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
  refreshAgain = false;
  running?.abort();
  announceRemoval();
  // Now, because another tab's refresh can hold the lock for a while, and again
  // under the lock in case that refresh was already writing.
  await deleteCopy();
  // Again now that it is gone, so other tabs stop saying it is saved.
  announceRemoval();
  await exclusively(async () => {
    await deleteCopy();
    const registration = await navigator.serviceWorker.getRegistration("/");
    await registration?.unregister();
  });
  forgetCopy();
}

/** Refreshes an existing copy shortly after a change, folding quick edits together. */
export function refreshSoon() {
  if (!state.savedAt && !running) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    // A refresh already under way may have read the data before this change.
    if (running) refreshAgain = true;
    else void run(false);
  }, REFRESH_DELAY);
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
  const channel = new BroadcastChannel("worshiply-offline");
  channel.onmessage = ({ data: removedAt }: MessageEvent<number>) => {
    // A tab the browser had paused can hear of a removal late. It must not stop
    // a newer save, or forget a newer copy.
    if (runStarted <= removedAt) running?.abort();
    void isSaved()
      .then((saved) => {
        if (!saved) forgetCopy();
      })
      .catch(() => {});
  };
  removals = channel;
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", refreshIfOld);
  return () => {
    channel.close();
    if (removals === channel) removals = undefined;
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", refreshIfOld);
  };
}
