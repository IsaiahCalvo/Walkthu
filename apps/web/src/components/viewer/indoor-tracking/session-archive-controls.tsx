"use client";
import { useState } from "react";
import type { useSessionArchive } from "./session-archive";

/** Local export only; saved metadata selection never restores an engine pose or route. */
export function SessionArchiveControls({ archive, fallbackTail }: {
  archive: ReturnType<typeof useSessionArchive>; fallbackTail: () => void;
}) {
  const [selected, setSelected] = useState("");
  const state = archive.state;
  const saved = archive.sessions.filter(s => s.sessionId !== archive.currentSessionId);
  const status = !state ? "Recent data only" : state.phase === "failed" ? `Archive ${state.reason} · recent data only` :
    state.durableGapAttempts ? "Local archive has gaps" : `${state.durableRawRecords} records saved locally`;
  return <div className="space-y-1">
    {saved.length > 0 && <select aria-label="Local recording" value={selected} onChange={e => setSelected(e.target.value)}
      className="max-w-full rounded border border-white/15 bg-transparent px-1 py-1">
      <option value="">Current recording</option>
      {saved.map(s => <option key={s.sessionId} value={s.sessionId}>
        {new Date(s.createdAtReceiptUnixMs).toLocaleString()} · {s.footer === "closed" ? "closed" : "incomplete"} · {s.rawRecords} records
      </option>)}
    </select>}
    <button type="button" className="min-h-10 rounded-lg border border-white/15 px-2"
      onClick={() => void archive.exportLocal(selected || undefined, fallbackTail)}>Save local session</button>
    {selected && <button type="button" className="min-h-10 rounded-lg border border-white/15 px-2" onClick={() => {
      if (window.confirm("Delete this saved recording from this device? An unfinished recording in another tab will stop saving.")) {
        void archive.deleteLocal(selected); setSelected("");
      }
    }}>Delete saved recording</button>}
    <p aria-live="polite" aria-label="Local archive status">{archive.exportState ?? status}</p>
  </div>;
}
