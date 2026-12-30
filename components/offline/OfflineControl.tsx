"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CircleCheck, CloudOff, Download, RefreshCw, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  INITIAL_STATE,
  getOfflineState,
  removeOffline,
  saveOffline,
  startOffline,
  subscribeOffline,
} from "@/lib/offline-store";

const useOfflineState = () =>
  useSyncExternalStore(subscribeOffline, getOfflineState, () => INITIAL_STATE);

const formatSaved = (iso: string) =>
  new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));

/** Header button and dialog for this device's offline copy. */
export function OfflineControl() {
  const state = useOfflineState();
  const [open, setOpen] = useState(false);
  useEffect(() => startOffline(), []);
  if (!state.supported) return null;
  const { savedAt, progress } = state;
  const percent = progress?.total ? Math.floor((progress.done / progress.total) * 100) : 0;
  const label = savedAt ? "Saved offline" : "Save for offline";
  return (
    <>
      <button className="button quiet" aria-label={label} title={label} onClick={() => setOpen(true)}>
        {savedAt ? <CircleCheck size={16} /> : <Download size={16} />} <span>Offline</span>
      </button>
      {open &&
        createPortal(
          <ConfirmDialog
            title={savedAt ? "Saved on this device" : "Save for offline"}
            onCancel={() => setOpen(false)}
          >
            <div className="offline-details">
              {savedAt ? (
                <p>
                  Songs, {state.hasLineups && "lineups, "}and the Bible open without internet.
                  Updated {formatSaved(savedAt)}. The copy refreshes by itself when you use
                  Worshiply online.
                </p>
              ) : (
                <p>
                  Keep every song, lineup, and the Bible on this device so a service can run
                  without internet. Editing still needs a connection.
                </p>
              )}
              {!state.hasLineups && (
                <p>Lineups are included only when you are signed in.</p>
              )}
              {!savedAt && (
                <p>
                  On an iPhone or iPad, first use Share, then Add to Home Screen, and save from
                  the installed app. Safari can clear copies saved in a browser tab.
                </p>
              )}
              {progress && (
                <div className="offline-progress" role="status">
                  <progress max={100} value={percent} aria-label="Saving for offline" />
                  <span>{savedAt ? "Updating" : "Saving"}: {percent}%</span>
                </div>
              )}
              {state.signInNeeded && (
                <p role="status">Sign in to update. The saved lineups are being kept as they are.</p>
              )}
              {state.error && (
                <p className="field-error" role="alert">
                  {state.error}
                </p>
              )}
            </div>
            <div className="page-actions">
              {savedAt && (
                <button className="button" onClick={() => void removeOffline()}>
                  <Trash2 size={16} /> Remove
                </button>
              )}
              <button className="button" autoFocus onClick={() => setOpen(false)}>
                Close
              </button>
              <button
                className="button primary"
                disabled={!!progress}
                onClick={() => void saveOffline()}
              >
                {savedAt ? <RefreshCw size={16} /> : <Download size={16} />}{" "}
                {savedAt ? "Update now" : "Save"}
              </button>
            </div>
          </ConfirmDialog>,
          document.body,
        )}
    </>
  );
}

/** Says when screens show the saved copy, and offers the way back online. */
export function OfflineNotice() {
  const { usingCopy, copyShown, offlinePage, savedAt, signInNeeded } = useOfflineState();
  if (usingCopy)
    return (
      <div className="offline-notice no-print" role="status">
        <CloudOff size={16} />
        <span>
          Offline{savedAt && `: showing the copy from ${formatSaved(savedAt)}`}. Changes need
          internet.
        </span>
        <button onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  if (offlinePage || copyShown)
    return (
      <div className="offline-notice no-print" role="status">
        <span>You&apos;re back online. Reload to see the latest version.</span>
        <button onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  if (signInNeeded)
    return (
      <div className="offline-notice no-print" role="status">
        <span>Your sign-in ended. Sign in to keep this device&apos;s offline lineups up to date.</span>
      </div>
    );
  return null;
}
