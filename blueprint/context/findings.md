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

### F-23 [P3] open - A tab opened before the copy was saved in another tab does not refresh it after an edit

**File:** lib/offline-store.ts:271
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** The spec promises an automatic refresh after an edit. `refreshSoon()` does nothing while the tab's own `savedAt` is empty, and tabs are told about a removal but not about a save. Confirmed in Chrome: with a song editor open in one tab, the copy was saved in a second tab and the song was then renamed in the first. Eight seconds later the server had the new title, the copy had the old one, no refresh had been requested, and the first tab still said "Save for offline". It needs two tabs. By reading, it corrects itself when the app is next opened or brought to the front online, once the copy is over a minute old.
**Suggested fix:** Announce a finished save on the existing channel too, and have the handler read the saved state again as `startOffline()` does. No current requirement would be lost.
**Resolution:**

### F-24 [P3] open - A page whose reply stalls part-way stays on "Opening..." with no notice

**File:** public/sw.js:22
**Found:** 2026-12-30 by /audit independent (scope: current; lens: quality)
**Why it matters:** `fromNetwork()` counts the server as answering when the reply's headers arrive, so the 4-second limit does not cover the rest of the page. Confirmed in Chrome on a device with a saved copy: when a song page's reply stopped part-way and its data was also stalled, the page still said "Opening your chord sheet..." after 20 seconds, with no notice. When the reply was cut part-way, the page also stayed incomplete. An in-app click whose reply stopped half-way did nothing for 9 seconds. Reloading recovers. The window is narrow because the compressed page is only about 2.7 KB; the partial replies were simulated and never seen on a real connection. Data reads are not affected, because they wait for the whole reply.
**Suggested fix:** For pages and in-app navigation, read the whole body within the same time limit before answering, and treat a failed or slow body as no answer. This gives up progressive display of the page, which is small. No current requirement would be lost.
**Resolution:**
