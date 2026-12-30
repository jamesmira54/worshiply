import { SongPage } from "@/components/SongPage";
import { parseLineupQuery } from "@/lib/lineups";

const one = (value?: string | string[]) => (typeof value === "string" ? value : undefined);

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<"lineup" | "sunday" | "slot", string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const { lineupId, place } = parseLineupQuery({
    lineup: one(query.lineup),
    sunday: one(query.sunday),
    slot: one(query.slot),
  });
  return <SongPage slug={slug} lineupId={lineupId} place={place} />;
}
