# Findings

> **Generated file.** The findings ledger: review findings raised by `/audit`
> against the work in progress, each with a durable ID, severity (P0-P3), and
> status. `/implement` marks repaired findings `fixed`, a later `/audit` pass
> moves them to `closed`, and `/complete` refuses to merge while any P0 or P1
> finding is `open` or `fixed`, then archives resolved findings with the work
> and resets this file.

### F-08 [P3] open - Lockout expiry and the lineup de-duplication migration have no automated test

**File:** lib/server/db.ts:45
**Found:** 2026-11-05 by /audit independent (scope: current; lens: tests)
**Why it matters:** The two most delicate data paths in this feature are covered only by manual or live checks. The one-time lineup migration (lib/server/db.ts:45-47, `NEWER_LINEUP` at :57) deletes lineups and slots on first startup, and the lockout reservation SQL (lib/server/auth.ts:93-95) has three branches (count, lock at 5, restart after expiry). `npm run test:api` exercises only the sequential 5-failure path; nothing automated checks keeper selection (newest `updated_at`, tie broken by highest `id`), idempotence, or the post-expiry restart. This review confirmed all of them by running the exact SQL against an in-memory libsql database, so there is no known defect, but a later edit could regress them silently.
**Suggested fix:** Optional, proportional: add a small `node:test` file that runs the migration statements and the reservation statement against `createClient({ url: ":memory:" })` (already installed). That needs the SQL strings importable without `server-only`, for example by moving `NEWER_LINEUP` and the reservation SQL into a plain module. Alternatively accept the gap and rely on the live checks. No current requirement would be lost either way.
**Resolution:**

### F-09 [P3] open - Too-long reference video gives the generic length message, not the spec's YouTube message

**File:** lib/server/validation.ts:106
**Found:** 2026-11-05 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec's Data / contracts section says "A string that is too long or not a YouTube video gives 400 `{ error: "Paste a YouTube video link (youtube.com or youtu.be), or leave it empty." }`". `string("referenceVideo", 300)` throws first for a value over 300 characters, so the response is `referenceVideo must be text with at most 300 characters.` (confirmed by a `tsx` probe of `validateSong`). The status is still 400 and the editor's `maxLength={300}` keeps normal users from reaching it, so impact is limited to API callers and the raw field name `referenceVideo` in the message. The unit test only asserts `ApiError`, so it does not catch the wording.
**Suggested fix:** Either check the length separately and throw the YouTube message for an over-long string (keeping the existing type message for non-strings), or amend the spec's contract line to say over-long values get the existing length message. No current requirement would be lost either way.
**Resolution:**

### F-10 [P3] open - Reference video hint sits inside the label, so screen readers announce it twice

**File:** components/editor/SongMetadata.tsx:95
**Found:** 2026-11-05 by /audit independent (scope: current; lens: quality)
**Why it matters:** The hint `<span id="reference-video-hint">` is a child of the wrapping `<label className="video-field">`. When the value is invalid, the input's accessible name becomes "Reference video Use a YouTube video link, like https://youtu.be/…" and `aria-describedby` then announces the same hint again as the description. This is a minor accessibility polish issue, not a functional defect.
**Suggested fix:** Move the hint span out of the `<label>` (directly after it, inside the same grid cell), keeping `aria-invalid` and `aria-describedby` unchanged. No current requirement would be lost.
**Resolution:**

### F-11 [P1] closed - One failed download leaves Save stuck and disabled until the page is reloaded

**File:** lib/offline-store.ts:114
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** `downloadFiles` runs six workers under `Promise.all`. When one file fails, `run()` reports the error and sets `progress: null`, but the other five workers keep downloading and each calls `update({ progress })` afterwards. Progress is then never cleared, and the dialog disables Save / Update now while `progress` is set. Confirmed in Chrome against a production build with a single HTTP 500 for one Bible file: six seconds after the error the dialog said "Could not finish saving. Check your connection and try again." with "Saving: 98%" still showing and the Save button disabled. The same code runs for automatic refreshes after a new version. A page reload recovers, but nothing says so.
**Suggested fix:** Make the remaining workers stop, and settle, before `run()` clears progress. For example, give `downloadFiles` its own failure flag checked in the loop and before `update`, and await all workers with `Promise.allSettled` before rethrowing the first error. No current requirement would be lost.
**Resolution:** Download workers now all finish before a failure is reported, so Save becomes usable again and a retry works. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: with one font connection dropped, the dialog had no progress bar and an enabled Save button 0.2 to 4.7 seconds after the error, and the retry completed.

### F-12 [P2] closed - An edit made while a refresh is running never reaches the saved copy

**File:** lib/offline-store.ts:155
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec promises an automatic refresh after an edit. `refreshSoon()` calls `run(false)` two seconds after the edit, and `run()` returns silently when another run is active. If that run read the snapshot before the edit, the edit is dropped. Confirmed in Chrome: with a slow `/api/offline` reply, a song renamed during the refresh had the new title on the server and the old one in the saved copy 14 seconds later, and only one `/api/offline` request was made. The copy still shows as freshly updated. It corrects itself at a later refresh, and it needs a refresh slower than about two seconds.
**Suggested fix:** Remember that a refresh was requested while one was running and run once more when it finishes. No current requirement would be lost.
**Resolution:** An edit made during a refresh now queues one more refresh. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: with the first snapshot reply held for 7 seconds, a rename made meanwhile triggered a second `/api/offline` request after the first finished, and the saved copy got the new title.

### F-13 [P2] closed - After one slow answer, a server that answers in 1 to 4 seconds is treated as offline

**File:** public/sw.js:15
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec says to switch after 4 seconds without an answer. After one miss, `public/sw.js:15` waits only 1 second for the next 60 seconds, every further miss renews that window, and a late success never clears it. `lib/api.ts:31` applies the same 1 second while the copy is in use. Confirmed in Chrome: after one 5-second answer, a server steadily answering in 1.5 seconds gave the offline page on all four following page loads, although the same latency loaded normally beforehand. "Try again" is a reload, so using it keeps the device offline, and an admin on such a connection cannot edit. Leaving the app idle for a minute recovers.
**Suggested fix:** Clear the short wait when the late network answer eventually arrives (in both files), and do not renew the 60-second window on a miss that used the short wait. The fast fallback on a dead connection stays.
**Resolution:** A late answer restores the normal 4-second wait, and short-wait misses no longer extend the one-minute window. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: after one 5-second answer, five consecutive page loads at 1.5 seconds were all live. A dead server still falls back.

### F-14 [P2] closed - The saved-copy notice disappears while the old copy is still on screen

**File:** lib/offline-store.ts:127
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec requires a notice, with its date, when the saved copy is in use. `saveCopy()` calls `setUsingCopy(false)` as soon as a background refresh reaches the server, and `lib/api.ts:37` does the same when any other read succeeds, but the screen keeps the data it already took from the copy. Confirmed in Chrome: a song page showing the copy lost its notice within 2 seconds of a refresh, without reloading the song. The user then sees possibly outdated, read-only content with no explanation and no "Try again" button.
**Suggested fix:** Keep the notice until the screen is reloaded or reads again. For example, when a refresh reaches the server while the copy is showing, switch to the existing "You're back online. Reload" message instead of clearing the notice. No current requirement would be lost.
**Resolution:** The notice changes to "You're back online" with Reload while the page may still show the copy. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: once the server answered, the notice changed to "You're back online" with Reload while the copy was on screen; Reload cleared it.

### F-15 [P2] closed - A page can hang on a weak connection because its own script is not in the saved copy

**File:** lib/offline-store.ts:134
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** Only the scripts named by `/offline` are saved. `/songs`, song pages, `/lineups`, lineup pages, and `/bible` each name one more script that is not saved, and `public/sw.js:42` waits for it on the network without a time limit. If the page itself arrives within 4 seconds but that script stalls, there is no fallback. Confirmed in Chrome with saved copy present and scripts and API stalled: after 9 seconds a song page still said "Opening your chord sheet..." with no notice, and `/bible` showed but did not respond. A fully dead connection works correctly, and a device that already has the script in its normal browser cache is not affected.
**Suggested fix:** When saving, also collect `pageAssets` from the pages usable offline (library, one song, lineups, one lineup, Bible) and keep them in the cleanup list. No current requirement would be lost.
**Resolution:** The copy now includes the scripts of every page usable offline. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: with the browser cache cleared and scripts, data, and API stalled, the library, a song, the lineup list, a lineup, and a Bible lookup all worked, with no script requested from the network.

### F-16 [P3] closed - Signing out leaves saved lineups in place while another tab is refreshing

**File:** lib/offline-store.ts:187
**Found:** 2026-12-30 by /audit independent (scope: current; lens: security)
**Why it matters:** `removeOffline()` can abort a refresh only in its own tab and otherwise waits for the shared lock. Confirmed in Chrome: with a second tab in a slow refresh, 5 seconds after Sign out the session was ended (401), the button was still busy, and the lineups were still saved. They were removed when the other tab finished. By the code path, closing the browser during that wait would leave the lineups on a shared computer; that last step was not tested.
**Suggested fix:** Delete the data cache immediately on sign-out, then take the lock and do the full removal as now. No current requirement would be lost.
**Resolution:** Signing out deletes the caches at once, and a refresh in another tab no longer restores them. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: with another tab mid-refresh, both caches were gone 0.7 seconds after Sign out and did not return after the signing-out tab was closed. A separate first-save case is F-19.

### F-17 [P2] closed - On a slow connection, a song or lineup missing from the copy shows an error instead of loading

**File:** lib/api.ts:62
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** After 4 seconds `read()` asks the saved copy. When the copy lacks the item, `answerOffline` throws and the server answer still on its way is discarded. Confirmed in Chrome with API answers taking 5 seconds: a device without a copy opened a newly added song at 5 seconds, while a device with a copy showed "This song is not in the copy saved on this device." on both tries. Likewise, a signed-in person whose copy was saved signed out got "Lineups were not saved on this device. Connect to the internet and sign in to save them." So saving a copy makes new songs and lineups harder to open on a weak connection. Reloading works once a background refresh has added the item. `read()` has no automated tests.
**Suggested fix:** When the copy cannot answer, wait for the network and use the copy's explanation only if the network fails. Add a unit test for `read()`. No current requirement would be lost.
**Resolution:** When the copy lacks an item, the read keeps waiting for the server, up to 30 more seconds, and uses the copy's explanation only if no answer comes. Covered by `tests/api-reads.test.ts` and confirmed in Chrome with 5-second answers for a new song and for lineups. Re-reviewed 2026-12-30 by /audit independent at 9225075 in Chrome: with 5-second API answers a song missing from the copy opened after 5.1 seconds and lineups loaded on a device whose copy was saved signed out; the song also opened with the page itself slow. With the connection cut, the explanation still appears. Whole pages the copy lacks are a separate case, F-20.

### F-18 [P3] closed - The offline notice stays on the Users page after the server has answered

**File:** lib/api.ts:61
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** `showingCopy()` runs before it is known whether the copy can answer. For `/api/users` it cannot, so `read()` returns the network answer without calling `serverReached()`. Confirmed in Chrome with a 5-second answer: the live user list was shown under "Offline: showing the copy from ... Changes need internet." Nothing on the page came from the copy and changes would work.
**Suggested fix:** Call `showingCopy()` only when the copy supplied the answer, and `serverReached()` when a late network answer is used. This fits the same change as F-17. No current requirement would be lost.
**Resolution:** The notice turns on only when the copy supplied the answer or the server could not be reached; a late server answer turns it off. Covered by `tests/api-reads.test.ts` and confirmed in Chrome on the Users page. Re-reviewed 2026-12-30 by /audit independent at 9225075 in Chrome: with a 5-second answer the live user list appeared with no offline notice.

### F-19 [P3] closed - Lineups can be saved after sign-out when another tab is doing its first save

**File:** lib/offline-store.ts:180
**Found:** 2026-12-30 by /audit independent (scope: current; lens: security)
**Why it matters:** The guard against restoring a removed copy applies only when a copy existed at the start (`wasSaved`). During a first save there is none, so the only protection is the signing-out tab's second delete, which waits for the save to finish. Confirmed in Chrome: with a first save running in one tab, signing out in a second tab and closing that tab during the wait left one lineup saved on the device although the session had ended (401). It needs two tabs, a first save in progress, and closing the tab early; otherwise the second delete removes the copy.
**Suggested fix:** Let removal signal a running save in any tab, for example a `BroadcastChannel` message that aborts it, or have the save recheck the sign-in just before storing lineups. No current requirement would be lost.
**Resolution:** Removing the copy now tells other tabs, which stop a save under way and delete what it wrote. Covered by `tests/offline-store.test.ts` and confirmed in Chrome with the signing-out tab closed mid-save. Re-reviewed 2026-12-30 by /audit independent at 9225075 in Chrome: with a first save running in one tab, signing out in a second tab and closing it left neither cache behind, showed no error, and Save worked again. Two different save stages were tried.

### F-20 [P2] fixed - On a slow connection, pages the copy lacks show "This page needs the internet" instead of loading

**File:** public/sw.js:37
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec says anything the copy lacks keeps waiting for the server. `page()` serves the saved offline page after 4 seconds for every address, including pages `OfflineApp` cannot show: sign-in, Users, the new-song page, and the song editor. Confirmed in Chrome with the server answering in 5 seconds: without a copy, the new-song, Users, and edit pages opened in about 5.3 seconds; with a copy, all of them and `/sign-in` showed "This page needs the internet" at 4.2 seconds, and a second try did the same. So on such a connection a prepared device cannot sign in, even when the app asks for that to keep its lineups updated, and an admin cannot edit. Faster connections and the pages used during a service are not affected. F-17 repaired the same problem for data reads only.
**Suggested fix:** In `page()`, for addresses the offline page cannot show, keep waiting for the network and use the saved page only if the network fails. Add a case to `tests/service-worker.test.ts`. No current requirement would be lost.
**Resolution:** Pages the copy cannot show now wait up to 30 seconds for the server, and use the saved page only when it fails or does not answer. Covered by `tests/service-worker.test.ts` and confirmed in Chrome at 5 seconds for sign-in, Users, and adding and editing songs. Awaiting re-review.

### F-21 [P3] fixed - On a slow connection, the song editor tells the admin "Only the admin can edit songs"

**File:** components/editor/SongEditor.tsx:33
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The editor reads the song through `api()`. After 4 seconds the saved copy answers with `canEdit: false`, and the editor takes that as a refusal. Confirmed in Chrome, signed in as admin with API answers taking 5 seconds: the edit page said "This song is view-only here. Only the admin can edit songs." A notice offers a reload, but at the same speed the reload gives the same result. The reason shown is wrong; nothing is lost or overwritten.
**Suggested fix:** Let the editor's read skip the saved copy and wait for the server, for example with an option on `api()`, or at least show an offline message when the answer came from the copy. No current requirement would be lost.
**Resolution:** The song editor now always reads the song from the server, never from the copy. Covered by `tests/api-reads.test.ts` and confirmed in Chrome with 5-second answers. Awaiting re-review.

### F-22 [P3] fixed - After Remove or sign-out in one tab, other open tabs still say "Saved offline"

**File:** lib/offline-store.ts:296
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The removal message only aborts a running save. A tab that is not saving keeps its old state. Confirmed in Chrome: one second after Remove in one tab, a second tab's button still said "Saved offline" although the copy was gone. By reading, its dialog also still says songs and the Bible open without internet, until its next refresh. Someone could trust that tab when preparing a device. It needs two tabs and corrects itself at the next refresh or reload.
**Suggested fix:** Have the message handler also call `forgetCopy()`. No current requirement would be lost.
**Resolution:** Other tabs are told once the copy is gone and update their state. The message carries its time, so a tab that hears it late does not stop a newer save or forget a newer copy. Covered by `tests/offline-store.test.ts`; the label was confirmed in Chrome for Remove and sign-out. Awaiting re-review.
