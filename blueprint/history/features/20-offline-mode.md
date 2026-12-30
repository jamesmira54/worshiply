# Feature: Offline mode

**From build-plan:** feature 20
**Build attempt:** 1
**Branch:** feature/offline-mode
**Status:** verified

## Goal

A device prepared beforehand can run a whole church service with no internet or
a very weak connection.

## In scope

- **Offline button** in the header: saves all songs, all lineups (signed-in only),
  the KJV, fonts, and the app itself, with progress, Update now, and Remove.
- **Read-only offline use:** library search and filters, song pages, transpose,
  Perform, Present with the projector window, lineups, and Bible lookup.
- **Weak connections:** switch to the saved copy after 4 seconds without an answer.
  Anything the copy lacks keeps waiting for the server.
- **Automatic refresh** when opened online, on reconnect, and after an edit. A
  failed refresh or an expired sign-in keeps the previous copy.
- **Notice** when the saved copy is in use, with its date.
- **Installable app:** manifest and icons.

## Out of scope

- Editing offline, sync, and conflict handling.
- PDF and Word export and reference videos offline.

## Build loop

One review after all steps (`stepReview: feature`), no checkpoint commits.

## Build steps

- [x] 1. **Offline page and service worker.** Done when a song URL opens and
  refreshes under its own address with the server unreachable.
- [x] 2. **Snapshot data.** Done when `GET /api/offline` returns lineups only when
  signed in, and unit tests cover the offline answers.
- [x] 3. **Save, refresh, remove.** Done when the copy survives a browser restart,
  picks up outside edits and new versions, keeps lineups after sign-in expires,
  and is gone after sign-out.
- [x] 4. **Installable app.** Done when the manifest and icons are served.
- [x] 5. **Docs.** Done when the README has a "before the service" checklist.
- [x] 6. **Repair review findings F-11 to F-16.** Done when each reported scenario
  passes in Chrome and the save, refresh, and service worker logic has unit tests.
- [x] 7. **Repair review findings F-17 to F-19.** Done when each reported scenario
  passes in Chrome and reads and sign-out during a first save have unit tests.
- [x] 8. **Repair review findings F-20 to F-22.** Done when each reported scenario
  passes in Chrome and has a unit test.

## Files / areas

- New: `public/sw.js`, `lib/offline.ts`, `lib/offline-store.ts`, `app/offline/`,
  `app/api/offline/`, `app/manifest.ts`, `components/offline/`, `tests/offline.test.ts`
- Changed: `components/editor/SongEditor.tsx`, `lib/api.ts`, `lib/lineups.ts`, `lib/server/db.ts`, `lib/server/validation.ts`,
  `components/AppHeader.tsx`, `components/presenter/PresenterView.tsx`,
  `app/songs/[slug]/page.tsx`, `app/globals.css`

## Data / contracts

- `GET /api/offline` returns `{ savedAt, songs, lineups }`. `lineups` is `null` when
  signed out. No database change.
- Browser caches: `worshiply-app` (files) and `worshiply-data` (the snapshot). The
  saved `/offline` page is written last and marks the copy as complete.

## Testing

- Unit tests in `tests/offline.test.ts`, `tests/offline-store.test.ts`,
  `tests/api-reads.test.ts`, and `tests/service-worker.test.ts`; the snapshot access rule in `npm run test:api`.
- Chrome against a production build with the network up, cut, and stalled.
- Not yet run: iPhone or iPad, and the live site.

## Notes for the AI

- The projector pop-up is outside the service worker, so its fonts are passed in
  as bytes.
- Links on the offline page do full page loads because Next's router believes the
  page is `/offline`.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":3533,"specSha256":"5bb42041f47400fb74c710e9ad9f11f379e232087e9ef12d8650808fa44cd5e2","branch":"refs/heads/feature/offline-mode","head":"2c491e315fd7021537f7e29ae96606246f56e277","baseRef":"refs/heads/main","baseCommit":"973e9c68cf6c8b18f5fb20fe6e0700c03e942a7a","sourceTree":"ad3b752c487a1027313c5cc59d4b732f673c5a44","absentOptional":[]} -->

## Findings

### 20/F-11 [P1] closed - One failed download leaves Save stuck and disabled until the page is reloaded

**File:** lib/offline-store.ts:114
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** `downloadFiles` runs six workers under `Promise.all`. When one file fails, `run()` reports the error and sets `progress: null`, but the other five workers keep downloading and each calls `update({ progress })` afterwards. Progress is then never cleared, and the dialog disables Save / Update now while `progress` is set. Confirmed in Chrome against a production build with a single HTTP 500 for one Bible file: six seconds after the error the dialog said "Could not finish saving. Check your connection and try again." with "Saving: 98%" still showing and the Save button disabled. The same code runs for automatic refreshes after a new version. A page reload recovers, but nothing says so.
**Suggested fix:** Make the remaining workers stop, and settle, before `run()` clears progress. For example, give `downloadFiles` its own failure flag checked in the loop and before `update`, and await all workers with `Promise.allSettled` before rethrowing the first error. No current requirement would be lost.
**Resolution:** Download workers now all finish before a failure is reported, so Save becomes usable again and a retry works. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: with one font connection dropped, the dialog had no progress bar and an enabled Save button 0.2 to 4.7 seconds after the error, and the retry completed.

### 20/F-12 [P2] closed - An edit made while a refresh is running never reaches the saved copy

**File:** lib/offline-store.ts:155
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec promises an automatic refresh after an edit. `refreshSoon()` calls `run(false)` two seconds after the edit, and `run()` returns silently when another run is active. If that run read the snapshot before the edit, the edit is dropped. Confirmed in Chrome: with a slow `/api/offline` reply, a song renamed during the refresh had the new title on the server and the old one in the saved copy 14 seconds later, and only one `/api/offline` request was made. The copy still shows as freshly updated. It corrects itself at a later refresh, and it needs a refresh slower than about two seconds.
**Suggested fix:** Remember that a refresh was requested while one was running and run once more when it finishes. No current requirement would be lost.
**Resolution:** An edit made during a refresh now queues one more refresh. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: with the first snapshot reply held for 7 seconds, a rename made meanwhile triggered a second `/api/offline` request after the first finished, and the saved copy got the new title.

### 20/F-13 [P2] closed - After one slow answer, a server that answers in 1 to 4 seconds is treated as offline

**File:** public/sw.js:15
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec says to switch after 4 seconds without an answer. After one miss, `public/sw.js:15` waits only 1 second for the next 60 seconds, every further miss renews that window, and a late success never clears it. `lib/api.ts:31` applies the same 1 second while the copy is in use. Confirmed in Chrome: after one 5-second answer, a server steadily answering in 1.5 seconds gave the offline page on all four following page loads, although the same latency loaded normally beforehand. "Try again" is a reload, so using it keeps the device offline, and an admin on such a connection cannot edit. Leaving the app idle for a minute recovers.
**Suggested fix:** Clear the short wait when the late network answer eventually arrives (in both files), and do not renew the 60-second window on a miss that used the short wait. The fast fallback on a dead connection stays.
**Resolution:** A late answer restores the normal 4-second wait, and short-wait misses no longer extend the one-minute window. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: after one 5-second answer, five consecutive page loads at 1.5 seconds were all live. A dead server still falls back.

### 20/F-14 [P2] closed - The saved-copy notice disappears while the old copy is still on screen

**File:** lib/offline-store.ts:127
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec requires a notice, with its date, when the saved copy is in use. `saveCopy()` calls `setUsingCopy(false)` as soon as a background refresh reaches the server, and `lib/api.ts:37` does the same when any other read succeeds, but the screen keeps the data it already took from the copy. Confirmed in Chrome: a song page showing the copy lost its notice within 2 seconds of a refresh, without reloading the song. The user then sees possibly outdated, read-only content with no explanation and no "Try again" button.
**Suggested fix:** Keep the notice until the screen is reloaded or reads again. For example, when a refresh reaches the server while the copy is showing, switch to the existing "You're back online. Reload" message instead of clearing the notice. No current requirement would be lost.
**Resolution:** The notice changes to "You're back online" with Reload while the page may still show the copy. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: once the server answered, the notice changed to "You're back online" with Reload while the copy was on screen; Reload cleared it.

### 20/F-15 [P2] closed - A page can hang on a weak connection because its own script is not in the saved copy

**File:** lib/offline-store.ts:134
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** Only the scripts named by `/offline` are saved. `/songs`, song pages, `/lineups`, lineup pages, and `/bible` each name one more script that is not saved, and `public/sw.js:42` waits for it on the network without a time limit. If the page itself arrives within 4 seconds but that script stalls, there is no fallback. Confirmed in Chrome with saved copy present and scripts and API stalled: after 9 seconds a song page still said "Opening your chord sheet..." with no notice, and `/bible` showed but did not respond. A fully dead connection works correctly, and a device that already has the script in its normal browser cache is not affected.
**Suggested fix:** When saving, also collect `pageAssets` from the pages usable offline (library, one song, lineups, one lineup, Bible) and keep them in the cleanup list. No current requirement would be lost.
**Resolution:** The copy now includes the scripts of every page usable offline. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: with the browser cache cleared and scripts, data, and API stalled, the library, a song, the lineup list, a lineup, and a Bible lookup all worked, with no script requested from the network.

### 20/F-16 [P3] closed - Signing out leaves saved lineups in place while another tab is refreshing

**File:** lib/offline-store.ts:187
**Found:** 2026-12-30 by /audit independent (scope: current; lens: security)
**Why it matters:** `removeOffline()` can abort a refresh only in its own tab and otherwise waits for the shared lock. Confirmed in Chrome: with a second tab in a slow refresh, 5 seconds after Sign out the session was ended (401), the button was still busy, and the lineups were still saved. They were removed when the other tab finished. By the code path, closing the browser during that wait would leave the lineups on a shared computer; that last step was not tested.
**Suggested fix:** Delete the data cache immediately on sign-out, then take the lock and do the full removal as now. No current requirement would be lost.
**Resolution:** Signing out deletes the caches at once, and a refresh in another tab no longer restores them. Covered by automated tests and confirmed in Chrome; re-reviewed 2026-12-30 by /audit independent at a5974a8 in Chrome: with another tab mid-refresh, both caches were gone 0.7 seconds after Sign out and did not return after the signing-out tab was closed. A separate first-save case is F-19.

### 20/F-17 [P2] closed - On a slow connection, a song or lineup missing from the copy shows an error instead of loading

**File:** lib/api.ts:62
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** After 4 seconds `read()` asks the saved copy. When the copy lacks the item, `answerOffline` throws and the server answer still on its way is discarded. Confirmed in Chrome with API answers taking 5 seconds: a device without a copy opened a newly added song at 5 seconds, while a device with a copy showed "This song is not in the copy saved on this device." on both tries. Likewise, a signed-in person whose copy was saved signed out got "Lineups were not saved on this device. Connect to the internet and sign in to save them." So saving a copy makes new songs and lineups harder to open on a weak connection. Reloading works once a background refresh has added the item. `read()` has no automated tests.
**Suggested fix:** When the copy cannot answer, wait for the network and use the copy's explanation only if the network fails. Add a unit test for `read()`. No current requirement would be lost.
**Resolution:** When the copy lacks an item, the read keeps waiting for the server, up to 30 more seconds, and uses the copy's explanation only if no answer comes. Covered by `tests/api-reads.test.ts` and confirmed in Chrome with 5-second answers for a new song and for lineups. Re-reviewed 2026-12-30 by /audit independent at 9225075 in Chrome: with 5-second API answers a song missing from the copy opened after 5.1 seconds and lineups loaded on a device whose copy was saved signed out; the song also opened with the page itself slow. With the connection cut, the explanation still appears. Whole pages the copy lacks are a separate case, F-20.

### 20/F-18 [P3] closed - The offline notice stays on the Users page after the server has answered

**File:** lib/api.ts:61
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** `showingCopy()` runs before it is known whether the copy can answer. For `/api/users` it cannot, so `read()` returns the network answer without calling `serverReached()`. Confirmed in Chrome with a 5-second answer: the live user list was shown under "Offline: showing the copy from ... Changes need internet." Nothing on the page came from the copy and changes would work.
**Suggested fix:** Call `showingCopy()` only when the copy supplied the answer, and `serverReached()` when a late network answer is used. This fits the same change as F-17. No current requirement would be lost.
**Resolution:** The notice turns on only when the copy supplied the answer or the server could not be reached; a late server answer turns it off. Covered by `tests/api-reads.test.ts` and confirmed in Chrome on the Users page. Re-reviewed 2026-12-30 by /audit independent at 9225075 in Chrome: with a 5-second answer the live user list appeared with no offline notice.

### 20/F-19 [P3] closed - Lineups can be saved after sign-out when another tab is doing its first save

**File:** lib/offline-store.ts:180
**Found:** 2026-12-30 by /audit independent (scope: current; lens: security)
**Why it matters:** The guard against restoring a removed copy applies only when a copy existed at the start (`wasSaved`). During a first save there is none, so the only protection is the signing-out tab's second delete, which waits for the save to finish. Confirmed in Chrome: with a first save running in one tab, signing out in a second tab and closing that tab during the wait left one lineup saved on the device although the session had ended (401). It needs two tabs, a first save in progress, and closing the tab early; otherwise the second delete removes the copy.
**Suggested fix:** Let removal signal a running save in any tab, for example a `BroadcastChannel` message that aborts it, or have the save recheck the sign-in just before storing lineups. No current requirement would be lost.
**Resolution:** Removing the copy now tells other tabs, which stop a save under way and delete what it wrote. Covered by `tests/offline-store.test.ts` and confirmed in Chrome with the signing-out tab closed mid-save. Re-reviewed 2026-12-30 by /audit independent at 9225075 in Chrome: with a first save running in one tab, signing out in a second tab and closing it left neither cache behind, showed no error, and Save worked again. Two different save stages were tried.

### 20/F-20 [P2] closed - On a slow connection, pages the copy lacks show "This page needs the internet" instead of loading

**File:** public/sw.js:37
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec says anything the copy lacks keeps waiting for the server. `page()` serves the saved offline page after 4 seconds for every address, including pages `OfflineApp` cannot show: sign-in, Users, the new-song page, and the song editor. Confirmed in Chrome with the server answering in 5 seconds: without a copy, the new-song, Users, and edit pages opened in about 5.3 seconds; with a copy, all of them and `/sign-in` showed "This page needs the internet" at 4.2 seconds, and a second try did the same. So on such a connection a prepared device cannot sign in, even when the app asks for that to keep its lineups updated, and an admin cannot edit. Faster connections and the pages used during a service are not affected. F-17 repaired the same problem for data reads only.
**Suggested fix:** In `page()`, for addresses the offline page cannot show, keep waiting for the network and use the saved page only if the network fails. Add a case to `tests/service-worker.test.ts`. No current requirement would be lost.
**Resolution:** Pages the copy cannot show now wait up to 30 seconds for the server, and use the saved page only when it fails or does not answer. Covered by `tests/service-worker.test.ts` and confirmed in Chrome at 5 seconds for sign-in, Users, and adding and editing songs. Re-reviewed 2026-12-30 by /audit independent at 2c491e3 in Chrome with every page and API answer taking 5 seconds: new song, Users, the song editor, and sign-in all opened, and signing in worked. With no answer at all, Users gave up after 30 seconds; when the connection was cut during the wait, the saved page appeared at once. Leaving a waiting Users page for a saved song took about 2 seconds.

### 20/F-21 [P3] closed - On a slow connection, the song editor tells the admin "Only the admin can edit songs"

**File:** components/editor/SongEditor.tsx:33
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The editor reads the song through `api()`. After 4 seconds the saved copy answers with `canEdit: false`, and the editor takes that as a refusal. Confirmed in Chrome, signed in as admin with API answers taking 5 seconds: the edit page said "This song is view-only here. Only the admin can edit songs." A notice offers a reload, but at the same speed the reload gives the same result. The reason shown is wrong; nothing is lost or overwritten.
**Suggested fix:** Let the editor's read skip the saved copy and wait for the server, for example with an option on `api()`, or at least show an offline message when the answer came from the copy. No current requirement would be lost.
**Resolution:** The song editor now always reads the song from the server, never from the copy. Covered by `tests/api-reads.test.ts` and confirmed in Chrome with 5-second answers. Re-reviewed 2026-12-30 by /audit independent at 2c491e3 in Chrome with 5-second answers: the editor opened with the song loaded. When the song request was cut, the page said "Could not reach Worshiply" and not that only the admin can edit.

### 20/F-22 [P3] closed - After Remove or sign-out in one tab, other open tabs still say "Saved offline"

**File:** lib/offline-store.ts:296
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The removal message only aborts a running save. A tab that is not saving keeps its old state. Confirmed in Chrome: one second after Remove in one tab, a second tab's button still said "Saved offline" although the copy was gone. By reading, its dialog also still says songs and the Bible open without internet, until its next refresh. Someone could trust that tab when preparing a device. It needs two tabs and corrects itself at the next refresh or reload.
**Suggested fix:** Have the message handler also call `forgetCopy()`. No current requirement would be lost.
**Resolution:** Other tabs are told once the copy is gone and update their state. The message carries its time, so a tab that hears it late does not stop a newer save or forget a newer copy. Covered by `tests/offline-store.test.ts`; the label was confirmed in Chrome for Remove and sign-out. Re-reviewed 2026-12-30 by /audit independent at 2c491e3 in Chrome: one second after Remove, and after sign-out, in one tab, the other tab said "Save for offline" and both caches were gone. The opposite case, saving in another tab, is F-23.

## Independent review

**Status:** passed
**Target commit:** 2c491e315fd7021537f7e29ae96606246f56e277
**Base commit:** 973e9c68cf6c8b18f5fb20fe6e0700c03e942a7a
**Base ref:** origin/main
**Spec hash:** 5bb42041f47400fb74c710e9ad9f11f379e232087e9ef12d8650808fa44cd5e2
**Prepared by:** claude
**Builder model:** claude-opus-5-6
**Requested reviewer:** claude
**Requested model:** claude-opus-5-6
**Requested execution:** automatic
**Requested at:** 2026-12-30T09:16:18Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** claude
**Reviewer model:** claude-opus-5-6
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-30T09:25:44Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

### Handoff

Review the active spec and the complete `973e9c6..2c491e3` delta in a fresh
session or isolated subagent without the builder conversation. Run all Audit lenses from scratch.
Run Check when required above. Do not edit product code, accept findings, or
reuse the existing findings as the review scope.

### Commands

- `npm run typecheck`: pass
- `npm test`: pass (87 tests, none skipped)
- `npm run build`: pass (it rewrote `next-env.d.ts`, which was restored)
- `npm run test:api`: pass, run as a temporary copy pointed at port 3490 instead of 3000, against a production build with a throwaway database
- Temporary Chrome probes against the production build with throwaway databases: pass, apart from the findings below and the harness faults named under Evidence

### Evidence

- F-20, F-21, and F-22: original scenarios repeated in Chrome and repaired; now closed.
- F-11 to F-19: repeated in Chrome at this commit and still repaired.
- With no answer from the server: the first saved page opened in 5.1 seconds, the next in 2.1, and Users gave up after 30.
- With the network cut after a browser restart: song, refresh, Perform next, Present with projector fonts, lineups, library search, and a Bible lookup worked.
- F-23 and F-24 were each reproduced in Chrome; F-24 used simulated partial replies.
- Harness faults: one older script expects Bible text the page does not show by default; another script covered the Bible lookup and passed. One new script timed out because its own stalled requests used up the browser's connections; its remaining checks passed in a corrected script.

### Findings

- F-23 (P3, open), F-24 (P3, open)
- F-20, F-21, F-22 closed
- F-08, F-09, F-10 (P3, open) are from earlier work and were not re-examined

### Remaining risk

- iPhone, iPad, Safari, Firefox, the live site, and Turso were not tested.
- A real weak connection was not tested; slow, stalled, and cut connections were simulated with a local proxy.
- A removal message reaching a paused tab late was checked only by a unit test.
- Updating a saved copy across two real builds was not tested; only removal of old files was simulated.
- Large libraries were not measured: every refresh downloads all songs and lineups in one reply.
- No lint command exists, and no dependency vulnerability scan was run.
