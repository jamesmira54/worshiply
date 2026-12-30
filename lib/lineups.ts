import type { SongCategory } from "@/types/song";
import { SLOT_KEYS, type Lineup, type SlotKey } from "@/types/lineup";

export const SLOTS: { key: SlotKey; label: string; category: SongCategory | null }[] = [
  { key: "singspiration", label: "Singspiration", category: "Singspiration" },
  { key: "worship1", label: "Worship song 1", category: "Praise & Worship" },
  { key: "worship2", label: "Worship song 2", category: "Praise & Worship" },
  { key: "closing", label: "Closing song", category: null },
];

export type LineupPlace = { id: string; sunday: string; slot: SlotKey };

/** A song link that remembers which lineup Sunday and slot it was opened from. */
export function lineupSongHref(slug: string, place: LineupPlace) {
  const query = new URLSearchParams({ lineup: place.id, sunday: place.sunday, slot: place.slot });
  return `/songs/${encodeURIComponent(slug)}?${query}`;
}

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Reads a song link's lineup query. Sunday and slot only matter with a lineup;
 * anything malformed is dropped. */
export function parseLineupQuery(query: {
  lineup?: string;
  sunday?: string;
  slot?: string;
}): { lineupId?: string; place?: LineupPlace } {
  const { lineup, sunday, slot } = query;
  if (!lineup || !UUID_PATTERN.test(lineup)) return {};
  const valid = sunday && DATE_PATTERN.test(sunday) && SLOT_KEYS.includes(slot as SlotKey);
  return {
    lineupId: lineup,
    place: valid ? { id: lineup, sunday, slot: slot as SlotKey } : undefined,
  };
}

/** A Sunday's assigned songs in slot order, skipping empty and removed slots. */
export function sundayQueue(lineup: Lineup, sunday: string) {
  const day = lineup.sundays.find((item) => item.date === sunday);
  if (!day) return [];
  return SLOTS.flatMap(({ key, label }) => {
    const value = day.slots[key];
    return value && !("removed" in value)
      ? [{ slot: key, label, slug: value.slug, title: value.title }]
      : [];
  });
}

export const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** ISO dates of every Sunday in a "YYYY-MM" month, computed in UTC. */
export function sundaysInMonth(month: string): string[] {
  const match = MONTH_PATTERN.exec(month);
  if (!match) throw new Error(`Invalid month: ${month}`);
  const year = Number(match[1]);
  const index = Number(match[2]) - 1;
  const first = new Date(Date.UTC(year, index, 1));
  const day = new Date(Date.UTC(year, index, 1 + ((7 - first.getUTCDay()) % 7)));
  const dates: string[] = [];
  while (day.getUTCMonth() === index) {
    dates.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 7);
  }
  return dates;
}

/** The first "YYYY-MM" at or after `from` that has no lineup yet. */
export function nextUnplannedMonth(from: string, planned: string[]) {
  let month = from;
  while (planned.includes(month)) {
    const [year, number] = month.split("-").map(Number);
    month = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
  }
  return month;
}

export type SundayTiming = "past" | "upcoming" | "future";

/** Where a Sunday (YYYY-MM-DD) falls relative to today (YYYY-MM-DD). Only the
 * one Sunday within the next 7 days, today included, is "upcoming". */
export function sundayTiming(date: string, today: string): SundayTiming {
  if (date < today) return "past";
  const weekAhead = new Date(`${today}T00:00:00Z`);
  weekAhead.setUTCDate(weekAhead.getUTCDate() + 7);
  return date < weekAhead.toISOString().slice(0, 10) ? "upcoming" : "future";
}

/** The viewer's local calendar date as YYYY-MM-DD. */
export function localDate(now: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function formatSunday(date: string) {
  return new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function formatMonth(month: string) {
  return new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
}
