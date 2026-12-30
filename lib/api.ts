import { answerOffline } from "@/lib/offline";
import {
  getOfflineState,
  readSnapshot,
  refreshSoon,
  serverReached,
  showingCopy,
} from "@/lib/offline-store";

const PATIENCE = 4000;
const SHORT_PATIENCE = 1000;
// How long a read the saved copy cannot answer keeps waiting for the server.
const LAST_PATIENCE = 30000;
// Whether the last read went unanswered; undefined before the first one.
let unanswered: boolean | undefined;

/** `live` reads wait for the server and never use the saved copy. */
type ApiInit = RequestInit & { live?: boolean };
type Reply = { ok: boolean; data: { error?: unknown } };

async function send(url: string, init?: RequestInit): Promise<Reply> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  return { ok: response.ok, data: await response.json().catch(() => ({})) };
}

// A successful read always has a JSON body. Anything else is a dropped
// connection or a Wi-Fi sign-in page standing in for the server.
async function sendRead(url: string, init?: RequestInit): Promise<Reply> {
  const response = await fetch(url, init);
  if (response.ok) return { ok: true, data: await response.json() };
  return { ok: false, data: await response.json().catch(() => ({})) };
}

/** Reads from the server, or from this device's saved copy when the server
 * cannot be reached or is too slow to be useful during a service. */
async function read(url: string, init?: ApiInit): Promise<Reply> {
  const network = sendRead(url, init);
  // An answer counts even when it comes too late for this read.
  const settled = network.then(
    (reply) => {
      unanswered = false;
      return reply;
    },
    () => null,
  );
  if (init?.live) {
    const reply = await network;
    serverReached();
    return reply;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<null>((resolve) => {
    const wait = (unanswered ?? getOfflineState().offlinePage) ? SHORT_PATIENCE : PATIENCE;
    timer = setTimeout(() => resolve(null), wait);
  });
  const reply = await Promise.race([settled, slow]);
  clearTimeout(timer);
  if (reply) {
    serverReached();
    return reply;
  }
  init?.signal?.throwIfAborted();
  unanswered = true;
  const snapshot = await readSnapshot();
  init?.signal?.throwIfAborted();
  if (!snapshot) return network;
  let explanation: unknown;
  try {
    const data = answerOffline(snapshot, url);
    if (data !== undefined) {
      showingCopy();
      return { ok: true, data: data as Reply["data"] };
    }
  } catch (error) {
    explanation = error;
  }
  // Not in the copy, but the server's answer may still be on its way.
  let lastTimer: ReturnType<typeof setTimeout> | undefined;
  const giveUp = new Promise<never>((_, reject) => {
    lastTimer = setTimeout(() => reject(new TypeError("No answer")), LAST_PATIENCE);
  });
  try {
    const late = await Promise.race([network, giveUp]);
    serverReached();
    return late;
  } catch (error) {
    init?.signal?.throwIfAborted();
    showingCopy();
    throw explanation ?? error;
  } finally {
    clearTimeout(lastTimer);
  }
}

export async function api<T>(url: string, init?: ApiInit): Promise<T> {
  const reading = !init?.method || init.method === "GET";
  let reply: Reply;
  try {
    reply = await (reading ? read(url, init) : send(url, init));
  } catch (error) {
    // Aborts, and explanations from the saved copy, pass through unchanged.
    if (!(error instanceof TypeError || error instanceof SyntaxError)) throw error;
    throw new Error(
      reading
        ? "Could not reach Worshiply. Check your internet connection and try again."
        : "You're offline. Connect to the internet to make changes.",
    );
  }
  if (!reply.ok)
    throw new Error(
      typeof reply.data.error === "string"
        ? reply.data.error
        : "Unable to complete this request. Please try again.",
    );
  if (!reading) refreshSoon();
  return reply.data as T;
}

export async function shareSong(slug: string, title: string, native = false) {
  const url = new URL(
    `/songs/${encodeURIComponent(slug)}`,
    window.location.origin,
  ).href;
  if (native && navigator.share) {
    await navigator.share({ title, url });
    return "Shared";
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    return "Link copied";
  }
  window.prompt("Copy this song link", url);
  return "Song link ready";
}
