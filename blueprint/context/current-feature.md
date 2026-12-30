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
