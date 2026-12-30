# Feature: Song migration

**From build-plan:** feature 19
**Build attempt:** 1
**Branch:** feature/song-migration
**Status:** verified

## Goal

The admin exports every song to one Excel file and imports it in another
environment, so a songbook can move between databases.

## In scope

- **Export songs** and **Import songs** on the library page, admin only.
- Export covers every song, ignoring filters, and fails rather than writing an incomplete file.
- Import previews new, already present, and invalid songs (by sheet row) before saving.
- Songs with the same title and artist (ignoring case and outer spaces) are
  skipped, matched by count. Existing songs are never changed.
- Import stops at the first save failure. Importing the same file again resumes it.

## Out of scope

- Lineups, users, original dates, and exact slugs.
- Updating existing songs from a file.

## Build loop

One review packet after all steps; checkpoint commits are disabled.

## Build steps

- [x] 1. Transfer logic and Excel read/write. Done when: every song field survives a real `.xlsx` round trip in `npm test`.
- [x] 2. Library page buttons, preview, progress, and summary. Done when: songs exported from one server import into another with identical fields, and a second import adds none.
- [x] 3. README migration instructions. Done when: the steps match the UI.

## Files / areas

- `lib/song-transfer.ts`, `lib/export/xlsx.ts`, `tests/song-transfer.test.ts`
- `components/SongTransfer.tsx`, `components/SongLibrary.tsx`, `app/globals.css`
- `package.json`, `README.md`

## Data / contracts

- No database or API change: export reads `GET /api/songs`, import uses `POST /api/songs`.
- One "Songs" sheet, one text column per `SongInput` field, plus "Lyrics (continued)"
  for lyrics past Excel's 32,767-character cell limit.
- Line endings become `\n`, and control characters that Excel cannot store are removed.

## Testing

Unit tests cover the file format, row errors, and duplicate matching. The UI and
a two-server migration are verified in a real browser.

## Notes for the AI

- `validateSong` on the server stays the authority; the preview reuses it.
- Songs are imported last row first, so "Recently updated" order is kept.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":2225,"specSha256":"e4becdfd2465746a47016266218a9387e15939c0733436e8d3129ce902467ce4","branch":"refs/heads/feature/song-migration","head":"973e9c68cf6c8b18f5fb20fe6e0700c03e942a7a","baseRef":"refs/heads/main","baseCommit":"973e9c68cf6c8b18f5fb20fe6e0700c03e942a7a","sourceTree":"4a2bf082539eb4f56500ef242330595369bc0cb6","absentOptional":[]} -->
