import type { Lineup } from "@/types/lineup";
import type { Song } from "@/types/song";

export interface OfflineSnapshot {
  savedAt: string;
  songs: Song[];
  /** null when the copy was saved while signed out. */
  lineups: Lineup[] | null;
}

const PAGE_SIZE = 12;
const lower = (value: string) => value.toLowerCase();
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Mirrors listSongs() in lib/server/db.ts.
function songList(songs: Song[], params: URLSearchParams) {
  const search = lower(params.get("search") || "");
  const key = params.get("key");
  const category = params.get("category");
  const page = Number(params.get("page") || "1");
  const matches = songs
    .filter(
      (song) =>
        (!search || lower(song.title).includes(search) || lower(song.artist).includes(search)) &&
        (!key || song.defaultKey === key) &&
        (!category || song.category === category),
    )
    .sort(
      (a, b) =>
        (params.get("sort") === "title"
          ? compare(lower(a.title), lower(b.title))
          : compare(b.updatedAt, a.updatedAt)) || compare(a.id, b.id),
    );
  return {
    songs: matches
      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map((song) => ({ ...song, canEdit: false })),
    total: matches.length,
    page,
    pageSize: PAGE_SIZE,
  };
}

/** Answers a read from the saved copy in the API's own shape, always read-only.
 * Returns undefined for reads the copy does not cover. */
export function answerOffline(snapshot: OfflineSnapshot, url: string): unknown {
  const { pathname, searchParams } = new URL(url, "http://offline.invalid");
  const [, , resource, encodedId, extra] = pathname.split("/");
  if (extra !== undefined) return undefined;
  const id = encodedId && decodeURIComponent(encodedId);
  if (resource === "songs") {
    if (!id) return songList(snapshot.songs, searchParams);
    const song = snapshot.songs.find((item) => item.slug === id);
    if (!song) throw new Error("This song is not in the copy saved on this device.");
    return { song, canEdit: false };
  }
  if (resource === "lineups") {
    if (!snapshot.lineups)
      throw new Error(
        "Lineups were not saved on this device. Connect to the internet and sign in to save them.",
      );
    if (!id)
      return {
        lineups: snapshot.lineups.map(({ id, month, updatedAt }) => ({ id, month, updatedAt })),
      };
    const lineup = snapshot.lineups.find((item) => item.id === lower(id));
    if (!lineup) throw new Error("This lineup is not in the copy saved on this device.");
    return { lineup, canEdit: false };
  }
  return undefined;
}

/** The scripts and stylesheets a page's HTML refers to. */
export function pageAssets(html: string) {
  const found = html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? [];
  return [...new Set(found.map((path) => path.replaceAll("&amp;", "&")))];
}
