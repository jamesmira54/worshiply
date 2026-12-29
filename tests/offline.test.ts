import test from "node:test";
import assert from "node:assert/strict";
import { answerOffline, pageAssets, type OfflineSnapshot } from "../lib/offline";
import { parseLineupQuery } from "../lib/lineups";
import type { Song } from "../types/song";

const LINEUP_ID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const song = (n: number, patch: Partial<Song> = {}) =>
  ({
    id: `id-${String(n).padStart(2, "0")}`,
    slug: `song-${n}`,
    title: `Song ${n}`,
    artist: "",
    category: "Praise & Worship",
    defaultKey: "C",
    updatedAt: `2026-01-${String(n).padStart(2, "0")}T00:00:00.000Z`,
    ...patch,
  }) as Song;
const snapshot: OfflineSnapshot = {
  savedAt: "2026-02-01T00:00:00.000Z",
  songs: [
    ...Array.from({ length: 13 }, (_, i) => song(i + 1)),
    song(14, { title: "amazing Grace", artist: "John Newton", category: "Hymnal", defaultKey: "G" }),
  ],
  lineups: [
    {
      id: LINEUP_ID,
      month: "2026-02",
      updatedAt: "2026-01-20T00:00:00.000Z",
      sundays: [
        {
          date: "2026-02-01",
          slots: { singspiration: null, worship1: null, worship2: null, closing: { removed: true } },
        },
      ],
    },
  ],
};
type List = { songs: (Song & { canEdit: boolean })[]; total: number; page: number; pageSize: number };
const list = (query: string) => answerOffline(snapshot, `/api/songs?${query}`) as List;

test("the saved library pages newest first and is read-only", () => {
  const first = list("search=&key=&category=&sort=updated&page=1");
  assert.equal(first.total, 14);
  assert.equal(first.songs.length, 12);
  assert.equal(first.songs[0].slug, "song-14");
  assert.ok(first.songs.every((item) => item.canEdit === false));
  assert.deepEqual(list("page=2").songs.map((item) => item.slug), ["song-2", "song-1"]);
  assert.deepEqual(list("page=9").songs, []);
});

test("the saved library searches, filters, and sorts like the server", () => {
  assert.deepEqual(list("search=AMAZING").songs.map((item) => item.slug), ["song-14"]);
  assert.equal(list("search=newton").total, 1);
  assert.equal(list("search=%25").total, 0);
  assert.equal(list("key=G").total, 1);
  assert.equal(list("category=Hymnal").total, 1);
  assert.equal(list("category=Hymnal&key=C").total, 0);
  assert.equal(list("sort=title").songs[0].title, "amazing Grace");
});

test("a saved song opens by slug and a missing one explains itself", () => {
  assert.deepEqual(answerOffline(snapshot, "/api/songs/song-3"), {
    song: snapshot.songs[2],
    canEdit: false,
  });
  assert.throws(() => answerOffline(snapshot, "/api/songs/unknown"), /not in the copy/);
});

test("saved lineups list and open read-only", () => {
  assert.deepEqual(answerOffline(snapshot, "/api/lineups"), {
    lineups: [{ id: LINEUP_ID, month: "2026-02", updatedAt: "2026-01-20T00:00:00.000Z" }],
  });
  assert.deepEqual(answerOffline(snapshot, `/api/lineups/${LINEUP_ID.toUpperCase()}`), {
    lineup: snapshot.lineups![0],
    canEdit: false,
  });
  assert.throws(() => answerOffline(snapshot, "/api/lineups/unknown"), /not in the copy/);
});

test("a copy saved while signed out has songs but no lineups", () => {
  const signedOut = { ...snapshot, lineups: null };
  assert.equal((answerOffline(signedOut, "/api/songs") as List).total, 14);
  assert.throws(() => answerOffline(signedOut, "/api/lineups"), /sign in/);
});

test("reads outside the copy are not answered", () => {
  assert.equal(answerOffline(snapshot, "/api/users"), undefined);
  assert.equal(answerOffline(snapshot, "/api/songs/a/b"), undefined);
});

test("page assets are found in tags and escaped inline data, once each", () => {
  const html =
    '<link href="/_next/static/a.css?dpl=1&amp;v=2"/><script src="/_next/static/b.js"></script>' +
    '<script>push("[\\"/_next/static/b.js\\",\\"/_next/static/c.js\\"]")</script>';
  assert.deepEqual(pageAssets(html), [
    "/_next/static/a.css?dpl=1&v=2",
    "/_next/static/b.js",
    "/_next/static/c.js",
  ]);
});

test("a song link's lineup query is validated", () => {
  const place = { lineup: LINEUP_ID, sunday: "2026-02-01", slot: "worship1" };
  assert.deepEqual(parseLineupQuery(place), {
    lineupId: LINEUP_ID,
    place: { id: LINEUP_ID, sunday: "2026-02-01", slot: "worship1" },
  });
  assert.deepEqual(parseLineupQuery({ ...place, slot: "nope" }), { lineupId: LINEUP_ID, place: undefined });
  assert.deepEqual(parseLineupQuery({ ...place, lineup: "nope" }), {});
  assert.deepEqual(parseLineupQuery({}), {});
});
