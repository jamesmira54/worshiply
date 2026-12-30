import test from "node:test";
import assert from "node:assert/strict";
import { buildSongsXlsx, readSongsXlsx } from "../lib/export/xlsx";
import { CELL_LIMIT, rowsToSongs, songsToRows, splitDuplicates } from "../lib/song-transfer";
import { blankSong, exampleSong } from "../lib/song-defaults";
import type { Song, SongInput } from "../types/song";

const saved = (input: Partial<SongInput>, updatedAt = "2026-01-01T00:00:00.000Z"): Song => ({
  ...exampleSong,
  ...input,
  id: "id",
  slug: "slug",
  createdAt: updatedAt,
  updatedAt,
});
const inputOf = ({ id, slug, createdAt, updatedAt, ...input }: Song) => input;

test("an Excel file restores every song field exactly", async () => {
  const songs = [
    saved({
      title: "=SUM(1,2)",
      artist: "Ñoño & <Söhne> 日本",
      category: "Hymnal",
      lyrics: "  [Verse 1]\n\n    [C]Leading  spaces [G/B]kept\t\n[Am7]& <b> \"quotes\" 🎵\n  ",
      originalKey: "F#m",
      defaultKey: "Bbm",
      bpm: "072",
      timeSignature: "4/4",
      capo: "3",
      notes: " +1 first line\n-second line ",
      chordDiagramType: "none",
      fontSize: 22,
      showChords: false,
      orientation: "landscape",
      referenceVideo: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    }),
    saved({ ...blankSong, title: "Blank details" }),
  ];
  const result = await readSongsXlsx(await buildSongsXlsx(songs));
  assert.deepEqual(result, { songs: songs.map(inputOf), errors: [] });
});

test("the longest allowed lyrics survive the Excel cell limit", async () => {
  const lyrics = "a".repeat(CELL_LIMIT - 1) + "🎵" + " b\n".repeat(9077);
  assert.ok(lyrics.length > 59900 && lyrics.length <= 60000);
  const song = saved({ lyrics });
  for (const cell of songsToRows([song])[1]) {
    assert.ok(cell.length <= CELL_LIMIT);
    assert.ok(cell.isWellFormed());
  }
  const result = await readSongsXlsx(await buildSongsXlsx([song]));
  assert.equal(result.songs[0].lyrics, lyrics);
});

test("characters Excel cannot store do not break the file", async () => {
  const song = saved({ lyrics: "one\r\ntwo\vthree\u0000\u0007" });
  const result = await readSongsXlsx(await buildSongsXlsx([song]));
  assert.equal(result.songs[0].lyrics, "one\ntwo\nthree");
});

test("hand-edited sheets accept numbers, reordered columns, and blank rows", () => {
  const { songs, errors } = rowsToSongs([
    ["lyrics", " TITLE ", "BPM", "Font size", "Show chords", "Unknown"],
    ["[C]Hi", 1000, 72, 18, false, "ignored"],
    [null, null, null, null, null, null],
    ["[C]Yo", "Defaults", null, null, null, null],
  ]);
  assert.deepEqual(errors, []);
  assert.equal(songs.length, 2);
  assert.deepEqual(
    [songs[0].title, songs[0].bpm, songs[0].fontSize, songs[0].showChords],
    ["1000", "72", 18, false],
  );
  assert.deepEqual(
    [songs[1].category, songs[1].originalKey, songs[1].timeSignature, songs[1].showChords],
    ["Praise & Worship", "C", "", true],
  );
});

test("invalid rows are reported by sheet row without losing valid songs", () => {
  const { songs, errors } = rowsToSongs([
    ["Title", "Lyrics", "Original key", "Time signature", "Font size", "Show chords"],
    ["Good", "", "C", "4/4", 14, "Yes"],
    ["", "No title", "C", "", 14, "Yes"],
    [],
    ["Bad key", "", "H", "", 14, "Yes"],
    ["Date", "", "C", new Date(), 14, "Yes"],
    ["Bad size", "", "C", "", "big", "Yes"],
    ["Bad flag", "", "C", "", 14, "maybe"],
  ]);
  assert.deepEqual(songs.map((song) => song.title), ["Good"]);
  assert.deepEqual(errors.map((error) => error.row), [3, 5, 6, 7, 8]);
  assert.match(errors[2].message, /Time signature is stored as a date/);
});

test("unusable files give a clear error", async () => {
  await assert.rejects(readSongsXlsx(new Blob(["not a spreadsheet"])), /Choose an Excel \.xlsx file/);
  assert.throws(() => rowsToSongs([]), /missing the Title or Lyrics/);
  assert.throws(() => rowsToSongs([["Title", "Artist"], ["A", "B"]]), /missing the Title or Lyrics/);
  assert.throws(() => rowsToSongs([["Title", "Lyrics"], [null, " "]]), /no songs/);
});

test("songs are exported newest first and imported oldest first", () => {
  const rows = songsToRows([
    saved({ title: "Old" }, "2025-01-01T00:00:00.000Z"),
    saved({ title: "New" }, "2026-01-01T00:00:00.000Z"),
  ]);
  assert.deepEqual(rows.slice(1).map((row) => row[0]), ["New", "Old"]);
  const { fresh } = splitDuplicates(rowsToSongs(rows).songs, []);
  assert.deepEqual(fresh.map((song) => song.title), ["Old", "New"]);
});

test("duplicates match title and artist, and an interrupted import resumes", () => {
  const song = (title: string, lyrics: string): SongInput => ({ ...blankSong, title, artist: "Us", lyrics });
  const songs = [song("Grace", "first"), song("Hope", "x"), song("Grace", "second")];
  assert.equal(splitDuplicates(songs, [{ title: " hope ", artist: "US" }]).skipped, 1);
  assert.equal(splitDuplicates(songs, [{ title: "Hope", artist: "Others" }]).skipped, 0);
  const all = splitDuplicates(songs, []).fresh;
  for (let done = 0; done <= all.length; done++)
    assert.deepEqual(splitDuplicates(songs, all.slice(0, done)).fresh, all.slice(done));
});
