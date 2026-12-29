import type { Song } from "@/types/song";
import { COLUMN_WIDTHS, rowsToSongs, songsToRows } from "@/lib/song-transfer";
import { downloadBlob } from "./layout";

export async function buildSongsXlsx(songs: Song[]): Promise<Blob> {
  const { default: writeExcelFile } = await import("write-excel-file/universal");
  const rows = songsToRows(songs).map((row, index) =>
    row.map((value) => ({
      value,
      type: String,
      format: "@",
      ...(index === 0 ? { fontWeight: "bold" as const } : {}),
    })),
  );
  return writeExcelFile(rows, {
    sheet: "Songs",
    stickyRowsCount: 1,
    columns: COLUMN_WIDTHS.map((width) => ({ width })),
  }).toBlob();
}

export async function exportSongs(songs: Song[]) {
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  downloadBlob(await buildSongsXlsx(songs), `worshiply-songs-${date}.xlsx`);
}

export async function readSongsXlsx(file: Blob) {
  const { readSheet } = await import("read-excel-file/universal");
  let rows;
  try {
    // Spacing is part of the lyrics, so cells must not be trimmed.
    rows = await readSheet(file, { trim: false });
  } catch {
    throw new Error("We could not read that file. Choose an Excel .xlsx file.");
  }
  return rowsToSongs(rows);
}
