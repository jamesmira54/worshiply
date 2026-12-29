"use client";
import { useEffect, useState } from "react";
import { BiblePage } from "@/components/bible/BiblePage";
import { LineupList } from "@/components/lineups/LineupList";
import { LineupPage } from "@/components/lineups/LineupPage";
import { SongLibrary } from "@/components/SongLibrary";
import { SongPage } from "@/components/SongPage";
import { parseLineupQuery } from "@/lib/lineups";
import { enterOfflinePage } from "@/lib/offline-store";

/** Follows links with full page loads: Next's router believes this page is
 * /offline, so its in-app navigation cannot be trusted here. */
function followLink(event: MouseEvent) {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link || link.origin !== window.location.origin || link.target || link.download) return;
  event.preventDefault();
  window.location.assign(link.href);
}

function screen({ pathname, searchParams }: URL) {
  const [, section = "", id, extra] = pathname.split("/");
  if (!extra) {
    if (section === "" || section === "offline" || (section === "songs" && !id))
      return <SongLibrary canEdit={false} />;
    if (section === "songs" && id !== "new") {
      const { lineupId, place } = parseLineupQuery(Object.fromEntries(searchParams));
      return <SongPage slug={decodeURIComponent(id)} lineupId={lineupId} place={place} />;
    }
    if (section === "lineups")
      return id ? <LineupPage id={decodeURIComponent(id)} /> : <LineupList canEdit={false} />;
    if (section === "bible" && !id) return <BiblePage />;
  }
  return (
    <main className="state-panel">
      <h1>This page needs the internet</h1>
      <p>Songs, lineups, and the Bible are still available from the menu.</p>
    </main>
  );
}

export function OfflineApp() {
  // The saved HTML is the same for every URL; the real one is known after mount.
  const [url, setUrl] = useState<URL | null>(null);
  useEffect(() => {
    enterOfflinePage();
    setUrl(new URL(window.location.href));
    document.addEventListener("click", followLink, true);
    return () => document.removeEventListener("click", followLink, true);
  }, []);
  return url && screen(url);
}
