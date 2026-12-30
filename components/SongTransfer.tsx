"use client";
import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import type { Song, SongInput } from "@/types/song";
import type { RowError } from "@/lib/song-transfer";
import { api } from "@/lib/api";
import { ConfirmDialog } from "./ConfirmDialog";

type Import = {
  fresh: SongInput[];
  skipped: number;
  errors: RowError[];
  status: "preview" | "importing" | "done";
  added: number;
  failure: string;
};

async function fetchAllSongs(): Promise<Song[]> {
  const songs = new Map<string, Song>();
  for (let page = 1; ; page++) {
    const result = await api<{ songs: Song[]; total: number; pageSize: number }>(
      `/api/songs?sort=title&page=${page}`,
    );
    for (const song of result.songs) songs.set(song.id, song);
    if (page * result.pageSize < result.total) continue;
    if (songs.size !== result.total)
      throw new Error("The library changed while it was being read. Please try again.");
    return [...songs.values()];
  }
}

const count = (total: number) => `${total} ${total === 1 ? "song" : "songs"}`;
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";

export function SongTransfer({ onImported }: { onImported: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"" | "export" | "read">("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [job, setJob] = useState<Import | null>(null);

  async function run(kind: "export" | "read", action: () => Promise<void>) {
    setBusy(kind);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  }
  const exportAll = () =>
    run("export", async () => {
      const songs = await fetchAllSongs();
      if (!songs.length) throw new Error("There are no songs to export yet.");
      const { exportSongs } = await import("@/lib/export/xlsx");
      await exportSongs(songs);
      setMessage(`${count(songs.length)} exported`);
    });
  const read = (file: File) =>
    run("read", async () => {
      const [{ readSongsXlsx }, { splitDuplicates }] = await Promise.all([
        import("@/lib/export/xlsx"),
        import("@/lib/song-transfer"),
      ]);
      const { songs, errors } = await readSongsXlsx(file);
      const { fresh, skipped } = splitDuplicates(songs, await fetchAllSongs());
      setJob({ fresh, skipped, errors, status: "preview", added: 0, failure: "" });
    });
  async function importSongs(current: Import) {
    let added = 0;
    let failure = "";
    setJob({ ...current, status: "importing" });
    for (const song of current.fresh) {
      try {
        await api("/api/songs", { method: "POST", body: JSON.stringify(song) });
      } catch (e) {
        failure = `Stopped at “${song.title}”: ${messageOf(e)}`;
        break;
      }
      added++;
      setJob({ ...current, status: "importing", added });
    }
    setJob({ ...current, status: "done", added, failure });
    onImported();
  }

  return (
    <>
      <button className="button" disabled={!!busy} onClick={() => void exportAll()}>
        <Download size={16} /> {busy === "export" ? "Exporting…" : "Export songs"}
      </button>
      <button className="button" disabled={!!busy} onClick={() => picker.current?.click()}>
        <Upload size={16} /> {busy === "read" ? "Reading…" : "Import songs"}
      </button>
      <input
        ref={picker}
        type="file"
        hidden
        aria-label="Excel file to import"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void read(file);
        }}
      />
      {error ? (
        <span className="action-feedback error" role="alert">{error}</span>
      ) : (
        message && <span className="action-feedback" role="status">{message}</span>
      )}
      {job && (
        <ImportDialog
          job={job}
          onClose={() => setJob(null)}
          onConfirm={() => void importSongs(job)}
        />
      )}
    </>
  );
}

function ImportDialog({
  job,
  onClose,
  onConfirm,
}: {
  job: Import;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { fresh, skipped, errors, status, added, failure } = job;
  const title = {
    preview: fresh.length ? `Import ${count(fresh.length)}?` : "No new songs to import",
    importing: "Importing songs…",
    done: failure ? "Import stopped" : "Import finished",
  }[status];
  return (
    <ConfirmDialog
      title={title}
      onCancel={() => {
        if (status !== "importing") onClose();
      }}
    >
      <div className="import-summary">
        {status === "importing" && (
          <>
            <progress aria-label="Import progress" max={fresh.length} value={added} />
            <p role="status">
              Importing {Math.min(added + 1, fresh.length)} of {fresh.length}. Keep this page open.
            </p>
          </>
        )}
        {status === "done" && <p role="status">{count(added)} added to your library.</p>}
        {failure && (
          <div role="alert">
            <p className="danger-text">{failure}</p>
            <p>Import the same file again to add the remaining songs.</p>
          </div>
        )}
        {status !== "importing" && skipped > 0 && (
          <p>{count(skipped)} already in your library, so not imported again.</p>
        )}
        {status !== "importing" && errors.length > 0 && (
          <>
            <p>{count(errors.length)} can’t be imported. Fix these rows in the file:</p>
            <ul>
              {errors.map(({ row, message }) => (
                <li key={row}>
                  Row {row}: {message}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {status !== "importing" && (
        <div className="page-actions">
          <button autoFocus className="button" onClick={onClose}>
            {status === "preview" && fresh.length ? "Cancel" : "Close"}
          </button>
          {status === "preview" && fresh.length > 0 && (
            <button className="button primary" onClick={onConfirm}>
              <Upload size={16} /> Import {count(fresh.length)}
            </button>
          )}
        </div>
      )}
    </ConfirmDialog>
  );
}
