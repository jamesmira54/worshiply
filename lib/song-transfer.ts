import type { Song, SongInput } from "@/types/song";
import { validateSong } from "@/lib/server/validation";

/** Excel's limit for one cell. Longer lyrics continue in a second column. */
export const CELL_LIMIT = 32767;
const LYRICS_CONTINUED = "Lyrics (continued)";

const COLUMNS: { header: string; field: keyof SongInput; width: number }[] = [
  { header: "Title", field: "title", width: 32 },
  { header: "Artist", field: "artist", width: 24 },
  { header: "Category", field: "category", width: 18 },
  { header: "Original key", field: "originalKey", width: 12 },
  { header: "Default key", field: "defaultKey", width: 12 },
  { header: "BPM", field: "bpm", width: 8 },
  { header: "Time signature", field: "timeSignature", width: 14 },
  { header: "Capo", field: "capo", width: 8 },
  { header: "Notes", field: "notes", width: 32 },
  { header: "Reference video", field: "referenceVideo", width: 44 },
  { header: "Chord diagrams", field: "chordDiagramType", width: 15 },
  { header: "Font size", field: "fontSize", width: 10 },
  { header: "Show chords", field: "showChords", width: 12 },
  { header: "Orientation", field: "orientation", width: 12 },
  { header: "Lyrics", field: "lyrics", width: 60 },
];
export const COLUMN_WIDTHS = [...COLUMNS.map((column) => column.width), 24];

// A blank cell in these columns means "use the default"; elsewhere it means empty text.
const DEFAULT_WHEN_BLANK = new Set<keyof SongInput>([
  "category",
  "originalKey",
  "defaultKey",
  "chordDiagramType",
  "fontSize",
  "showChords",
  "orientation",
]);

export type RowError = { row: number; message: string };
type SongIdentity = Pick<Song, "title" | "artist">;

// XML, and so Excel, cannot hold control characters. Word pastes use \v as a line break.
const cellText = (value: string) =>
  value
    .replace(/\r\n?|\v/g, "\n")
    .replace(/[\u0000-\u0008\u000c\u000e-\u001f\ufffe\uffff]/g, "");

function splitCell(text: string): [string, string] {
  if (text.length <= CELL_LIMIT) return [text, ""];
  const last = text.charCodeAt(CELL_LIMIT - 1);
  const end = last >= 0xd800 && last <= 0xdbff ? CELL_LIMIT - 1 : CELL_LIMIT;
  return [text.slice(0, end), text.slice(end)];
}

export function songsToRows(songs: Song[]): string[][] {
  const newestFirst = [...songs].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  return [
    [...COLUMNS.map((column) => column.header), LYRICS_CONTINUED],
    ...newestFirst.map((song) =>
      COLUMNS.flatMap(({ field }) => {
        if (field === "lyrics") return splitCell(cellText(song.lyrics));
        if (field === "showChords") return song.showChords ? "Yes" : "No";
        return cellText(String(song[field]));
      }),
    ),
  ];
}

const normalize = (value: unknown) => String(value ?? "").trim().toLowerCase();

function fieldValue(field: keyof SongInput, text: string): unknown {
  if (DEFAULT_WHEN_BLANK.has(field)) {
    const trimmed = text.trim();
    if (!trimmed) return undefined;
    if (field === "fontSize") return Number(trimmed);
    if (field === "showChords")
      return { yes: true, true: true, no: false, false: false }[trimmed.toLowerCase()] ?? trimmed;
    return trimmed;
  }
  return field === "lyrics" || field === "notes" ? text : text.trim();
}

export function rowsToSongs(rows: readonly (readonly unknown[])[]): {
  songs: SongInput[];
  errors: RowError[];
} {
  const headers = (rows[0] ?? []).map(normalize);
  const position = (header: string) => headers.indexOf(header.toLowerCase());
  if (position("Title") < 0 || position("Lyrics") < 0)
    throw new Error(
      "This file is missing the Title or Lyrics column. Choose a file made with Export songs.",
    );
  const columns = COLUMNS.map((column) => ({ ...column, index: position(column.header) }));
  const continued = position(LYRICS_CONTINUED);
  const songs: SongInput[] = [];
  const errors: RowError[] = [];
  rows.slice(1).forEach((cells, index) => {
    if (cells.every((cell) => !normalize(cell))) return;
    try {
      const input: Record<string, unknown> = {};
      for (const { header, field, index: at } of columns) {
        const cell = cells[at];
        if (cell instanceof Date)
          throw new Error(`${header} is stored as a date. Format the cell as text.`);
        let text = String(cell ?? "");
        if (field === "lyrics") text += String(cells[continued] ?? "");
        input[field] = fieldValue(field, text);
      }
      songs.push(validateSong(input));
    } catch (error) {
      errors.push({
        row: index + 2,
        message: error instanceof Error ? error.message : "This row could not be read.",
      });
    }
  });
  if (!songs.length && !errors.length) throw new Error("This file has no songs.");
  return { songs, errors };
}

const identity = (song: SongIdentity) =>
  JSON.stringify([normalize(song.title), normalize(song.artist)]);

/**
 * Returns new songs in import order: last row first, so the newest song is saved last.
 * Each library song matches one row, in that same order, so repeating an
 * interrupted import skips exactly the rows it already saved.
 */
export function splitDuplicates(songs: SongInput[], existing: SongIdentity[]) {
  const counts = new Map<string, number>();
  for (const song of existing)
    counts.set(identity(song), (counts.get(identity(song)) ?? 0) + 1);
  const fresh: SongInput[] = [];
  let skipped = 0;
  for (const song of [...songs].reverse()) {
    const left = counts.get(identity(song)) ?? 0;
    if (left) {
      counts.set(identity(song), left - 1);
      skipped++;
    } else fresh.push(song);
  }
  return { fresh, skipped };
}
