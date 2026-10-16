"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { IndoorDecision, IndoorSessionJournal } from "@walkthrough/shared";
import { ArchiveError, archiveFailure, openSessionArchive, validArchiveScope,
  type ArchiveScope, type ArchiveMetadata, type ArchiveStore } from "./session-archive-store";
import { SessionArchiveWriter, type ArchiveState } from "./session-archive-writer";
import { browserArchiveSaveEnvironment, saveArchive } from "./session-archive-export";

export function useSessionArchive({ scope, journal }: { scope?: ArchiveScope; journal: IndoorSessionJournal }) {
  const owner = scope?.ownerId, walkthrough = scope?.walkthroughId, readOnly = scope?.readOnly;
  const runtime = useMemo(() => {
    const writer = typeof owner === "string" && typeof walkthrough === "string" && validArchiveScope({ ownerId: owner, walkthroughId: walkthrough }) && !readOnly ?
      new SessionArchiveWriter({ ownerId: owner, walkthroughId: walkthrough, sessionId: journal.sessionId },
        `${Date.now()}-${globalThis.crypto?.randomUUID?.() ?? Math.random()}`) : null;
    return { writer, store: null as Promise<ArchiveStore> | null, generation: 0, active: false, exporting: false };
  }, [owner, walkthrough, readOnly, journal]);
  const writer = runtime.writer;
  const [state, setState] = useState<ArchiveState | null>(null);
  const [saved, setSaved] = useState<{ owner: typeof runtime; rows: ArchiveMetadata[] } | null>(null);
  const sessions = saved?.owner === runtime ? saved.rows : [];
  const [exportState, setExportState] = useState<string | null>(null);
  const lifetime = useRef(0);
  useEffect(() => {
    const ticket = ++lifetime.current;
    const localTicket = ++runtime.generation; runtime.active = true;
    if (!writer) { setState(null); setSaved(null); return () => { runtime.active = false; }; }
    // Strict Effects replay retains the same inert writer/connection. Real teardown flushes
    // then closes the connection, without inventing a durable closed-session footer.
    if (!runtime.store) runtime.store = openSessionArchive(globalThis.indexedDB);
    writer.attach(runtime.store);
    const refresh = () => setState(writer.snapshot()); refresh();
    const timer = setInterval(refresh, 500);
    void runtime.store.then(db => db.list(writer.key)).then(rows => { if (lifetime.current === ticket) setSaved({ owner: runtime, rows }); }).catch(() => {});
    return () => { runtime.active = false; clearInterval(timer); queueMicrotask(() => {
      if (!runtime.active && runtime.generation === localTicket) void writer.dispose();
    }); };
  }, [writer, runtime]);
  const append = (raw: unknown, decision: IndoorDecision) => {
    const result = journal.append(raw, decision); const attempt = journal.latestAttempt();
    if (writer && attempt) writer.offer(attempt);
    return result;
  };
  const exportLocal = async (sessionId: string | undefined, fallbackTail: () => void) => {
    if (runtime.exporting) return;
    runtime.exporting = true; const ticket = lifetime.current; setExportState("Preparing local recording…");
    try {
      if (!writer || !runtime.store) throw new ArchiveError("unsupported");
      const dbPromise = runtime.store;
      await saveArchive(dbPromise, { ...writer.key, sessionId: sessionId ?? journal.sessionId }, browserArchiveSaveEnvironment(), async () => {
        if (ticket !== lifetime.current || !runtime.active) throw new ArchiveError("interrupted");
        if (!sessionId || sessionId === journal.sessionId) await writer.flush();
      });
      if (ticket === lifetime.current) setExportState("Local archive downloaded. Open sessions remain incomplete.");
    } catch (e) {
      if (ticket !== lifetime.current) return;
      if (e && typeof e === "object" && "name" in e && e.name === "AbortError") setExportState("Export cancelled.");
      else { fallbackTail(); setExportState(`Current recording recent data only · archive ${archiveFailure(e)}.`); }
    } finally { runtime.exporting = false; }
  };
  return { append, state, sessions, exportState, exportLocal, close: () => writer?.close() };
}
