# Worshiply

A Next.js App Router application for writing, sharing, transposing, and exporting church chord sheets. Uses TypeScript, Tailwind CSS 4, and the supplied blue/teal/green palette.

## Run locally

Requires Node.js 20.9+ and npm.

```sh
npm install
npm run dev
```

Open http://localhost:3000. The library begins empty; **New song → Try an example** loads an original demonstration arrangement. Save is independent from export. A saved song receives a stable URL such as `/songs/a-song-for-the-morning`; duplicate titles receive numbered suffixes.

```sh
npm test
npm run typecheck
npm run build
npm start
```

## Architecture

- `types/song.ts` defines the persisted source and presentation preferences. Lyrics remain original editable bracket syntax; generated HTML is never stored.
- `lib/chord-parser.ts`, `lib/chord-transposer.ts`, and `lib/chord-diagrams.ts` are independent of React.
- `components/editor/` owns the editing workflow, metadata, and controls. `components/chord-sheet/` renders the same normalized data used by the exporters.
- `lib/server/db.ts` provides the data-access boundary. Route handlers validate inputs, check the signed-in role and request origins, and never send password or session hashes to clients. `lib/server/auth.ts` owns sign-in, sessions, and user management.
- `lib/export/` shares wrapping, metadata, chord parsing, and diagram data across exporters. **jsPDF** creates selectable PDF text with embedded Noto Sans fonts; **docx** creates editable Word text and fixed-width chord/lyric cells, readable by Google Docs. Only the instrument diagrams are raster images.

## Persistence and sharing

Songs persist in `data/worshiply.db`, outside source control. Restarting the server does not erase them. Back up this file before moving the application. Optional `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` use the same repository with remote storage; see `.env.example`.

All saved songs are publicly readable by people who can reach the server: anyone may view, transpose temporarily, print, export, or share them. There are two account roles:

- **Admin** - one account, defined by `ADMIN_USERNAME` and `ADMIN_PASSWORD` (see `.env.example`). It can create, edit, and delete songs and monthly lineups, and manage users at `/users`. Changing either variable replaces the admin and signs it out on the next startup. Without them, nobody can sign in as admin.
- **User** - created by the admin. Users can see everything, including monthly lineups, but cannot change anything.

Sign-in uses an HTTP-only, same-site session cookie that lasts 30 days. Passwords are stored as scrypt hashes. Five wrong passwords in a row lock that account for 15 minutes. There is no public sign-up or password recovery; the admin resets user passwords.

For access beyond this computer, deploy the Next.js Node server to a host with persistent storage or configure Turso. `localhost` links are for local preview only. Set `APP_ORIGIN` to the deployed HTTPS origin. Do not deploy a local SQLite database to an ephemeral serverless filesystem. No cloud services, production database, or deployment are provisioned by this repository.

## Vercel database setup

Vercel does not provide persistent local SQLite storage. The app refuses to use a local database on Vercel so songs cannot be saved into disposable storage.

1. Create a Turso database and obtain its database URL and authentication token.
2. In Vercel project settings, add `TURSO_DATABASE_URL` (the `libsql://...` URL) and `TURSO_AUTH_TOKEN` to the **Production** environment. Keep the token private.
3. Set `APP_ORIGIN` to `https://worshiply.azelandjames.com`, and add `ADMIN_USERNAME` and `ADMIN_PASSWORD` so the admin can sign in.
4. Redeploy. The app creates its tables automatically in the remote database. Keep using the same database URL for subsequent deployments.
5. Save a song, redeploy again, and verify that the song and its URL still work.

Use a separate database for Preview deployments if you enable saving there. Existing local songs are not automatically copied into Turso (see [Moving songs to another environment](#moving-songs-to-another-environment)); preserve any available `data/worshiply.db` backup before migrating. Connecting a new database does not recover records from a discarded filesystem.

## Moving songs to another environment

The admin can copy the whole songbook between environments (for example, local to production) with one Excel file:

1. In the source environment, open the song library and choose **Export songs**. This downloads every song, whatever filters are set.
2. In the target environment, sign in as admin, choose **Import songs**, and pick that `.xlsx` file. Review the counts, then confirm.

Songs whose title and artist already exist in the target are skipped, never overwritten. If an import is interrupted, import the same file again to add the rest. Lineups, user accounts, and original dates are not included, and song links are rebuilt from titles.

## Using Worshiply without internet

Each device can keep a read-only copy of every song, every lineup, and the Bible. Viewing, transposing, Perform, Present, Bible lookup, and printing then work without a connection.

Before the service, on every device that will be used:

1. Open the live site with internet and sign in. Lineups are saved only for signed-in people.
2. On an iPhone or iPad, use **Share, then Add to Home Screen** first and continue inside the installed app. Safari can clear copies saved in a browser tab.
3. Choose **Offline** in the header, then **Save**, and wait for "Saved on this device".
4. On the day, open the app once while online so the copy includes the latest changes, then turn Wi-Fi off and open a song and the lineup to confirm.

The copy refreshes when the app is opened online, when the connection returns, and after an edit. A yellow bar shows when the saved copy is in use and how old it is. Signing out removes the copy. Editing, PDF and Word export, and reference videos need internet. Saving is available on HTTPS sites and on `localhost` with a production build, not in `npm run dev`.

A signed-in person's copy stays on the device until that device goes online and signs out, even if the admin deletes the account. On a shared computer, sign out when finished.

How it works: `lib/offline-store.ts` fills the browser caches, `public/sw.js` serves the saved app when a page cannot load, and `lib/api.ts` answers reads from the saved data when the server does not respond.

## Music and documents

- Place chords immediately before lyric anchors: `[C]One line [G/B]with chords`.
- Section headings include Verse, Chorus, Pre-Chorus, Bridge, Intro, Instrumental, Outro, and Repeat Chorus. Blank lines and lyric whitespace are preserved.
- Transposition changes roots and slash bass notes while preserving modifiers. It does not rewrite the stored source. Changing an original key declares the source key; it is not a chord conversion.
- Common guitar voicings and movable major/minor/seventh shapes are supplied; unsupported voicings display an explicit unavailable message. Piano diagrams highlight pitch classes, not prescribed fingering or octave inversions.
- PDF and Word use A4 portrait/landscape layouts with measured wrapping, editable text, and page numbering. Noto Sans covers Latin, Greek, and Cyrillic text; additional script-specific fonts are needed for other writing systems. Word/Google Docs may substitute fonts if Noto Sans is not installed, so exact pagination may differ from the PDF.
- Print styles remove the entire editing interface. Browser print headers/footers are controlled by the print dialog.

## Verification

Unit tests cover parsing and whitespace, slash/modifier transposition, unique chords, guitar/piano pitch data, export wrapping, editable DOCX structure, PDF pagination, filename sanitization, song migration files, and API validation. `npm run test:api` checks the running API for persistence, slug collisions, search/filter, admin-only changes, read-only users, user management, sign-in lockout, cross-origin rejection, and cleanup. It needs the dev server running and the same `ADMIN_USERNAME` / `ADMIN_PASSWORD` in its environment.

With the local server running, `npm run test:api` repeats the API checks using temporary QA songs and deletes only the records it creates.

Noto Sans fonts are redistributed under the SIL Open Font License in `public/fonts/OFL.txt`.
