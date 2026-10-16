"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { serializeIndoorJournalMetadata, type IndoorDecision, type IndoorSessionJournal } from "@walkthrough/shared";
import { ArchiveError, archiveFailure, openSessionArchive, validArchiveScope,
  type ArchiveScope, type ArchiveMetadata, type ArchiveStore } from "./session-archive-store";
import { SessionArchiveWriter, type ArchiveState, type ArchiveDiagnostic } from "./session-archive-writer";
import { browserArchiveSaveEnvironment, saveArchive } from "./session-archive-export";

export function useSessionArchive({ scope, journal, diagnostic }: { scope?: ArchiveScope; journal: IndoorSessionJournal;
  diagnostic?: () => { queryAtSessionMs: number; snapshot: unknown } }) {
  const owner = scope?.ownerId, walkthrough = scope?.walkthroughId, readOnly = scope?.readOnly;
  const runtime = useMemo(() => {
    const writer = typeof owner === "string" && typeof walkthrough === "string" && validArchiveScope({ ownerId: owner, walkthroughId: walkthrough }) && !readOnly ?
      new SessionArchiveWriter({ ownerId: owner, walkthroughId: walkthrough, sessionId: journal.sessionId },
        `${Date.now()}-${globalThis.crypto?.randomUUID?.() ?? Math.random()}`) : null;
    return { writer, store: null as Promise<ArchiveStore> | null, generation: 0, active: false, exporting: false, exportAbort: null as AbortController | null };
  }, [owner, walkthrough, readOnly, journal]);
  const writer = runtime.writer;
  const [state, setState] = useState<ArchiveState | null>(null);
  const [saved, setSaved] = useState<{ owner: typeof runtime; rows: ArchiveMetadata[] } | null>(null);
  const sessions = saved?.owner === runtime ? saved.rows : [];
  const [exportState, setExportState] = useState<string | null>(null);
  const lifetime = useRef(0);
  useEffect(() => {
    const ticket = ++lifetime.current; setExportState(null);
    const localTicket = ++runtime.generation; runtime.active = true;
    if (!writer) { setState(null); setSaved(null); return () => { runtime.active = false; }; }
    // Strict Effects replay retains the same inert writer/connection. Real teardown flushes
    // then closes the connection, without inventing a durable closed-session footer.
    if (!runtime.store) {
      try { runtime.store = openSessionArchive(globalThis.indexedDB); }
      catch (error) { runtime.store = Promise.reject(error); }
    }
    writer.attach(runtime.store);
    const refresh = () => setState(writer.snapshot()); refresh();
    const timer = setInterval(refresh, 500);
    void runtime.store.then(db => db.list(writer.key)).then(rows => { if (runtime.active && lifetime.current === ticket) setSaved({ owner: runtime, rows }); }).catch(() => {});
    return () => { runtime.active = false; runtime.exportAbort?.abort(); clearInterval(timer); queueMicrotask(() => {
      if (!runtime.active && runtime.generation === localTicket) void writer.dispose();
    }); };
  }, [writer, runtime]);
  const append = useCallback((raw: unknown, decision: IndoorDecision) => {
    const result = journal.append(raw, decision); const attempt = journal.latestAttempt();
    if (writer && attempt) writer.offer(attempt);
    return result;
  }, [journal, writer]);
  const exportLocal = async (sessionId: string | undefined, fallbackTail: () => void) => {
    if (runtime.exporting) return;
    runtime.exporting = true; const controller = new AbortController(); runtime.exportAbort = controller;
    const ticket = lifetime.current; setExportState("Preparing local recording…");
    // Synchronous click observation, before the first await/native picker. Never EOF time.
    const observedThroughSequence = journal.latestAttempt()?.sequence ?? 0;
    let captured: ArchiveDiagnostic = { observedThroughSequence, serialized: null, reason: "not-requested" };
    if ((!sessionId || sessionId === journal.sessionId) && diagnostic && runtime.active) {
      try { const value = diagnostic();
        const fields = Object.getOwnPropertyDescriptors(value);
        const queryAtSessionMs = fields.queryAtSessionMs?.value;
        if (!fields.queryAtSessionMs || !fields.snapshot || !("value" in fields.queryAtSessionMs) || !("value" in fields.snapshot) ||
            typeof queryAtSessionMs !== "number" || !Number.isFinite(queryAtSessionMs) || queryAtSessionMs < 0) throw new ArchiveError("corrupt");
        captured = { observedThroughSequence, ...serializeIndoorJournalMetadata({ observedThroughSequence,
          queryAtSessionMs, snapshot: fields.snapshot.value }) };
      } catch { captured = { observedThroughSequence, serialized: null, reason: "callback-failed" }; }
    }
    try {
      if (!writer || !runtime.store) throw new ArchiveError("unsupported");
      const dbPromise = runtime.store;
      await saveArchive(dbPromise, { ...writer.key, sessionId: sessionId ?? journal.sessionId }, browserArchiveSaveEnvironment(), async () => {
        if (ticket !== lifetime.current || !runtime.active) throw new ArchiveError("interrupted");
        if (!sessionId || sessionId === journal.sessionId) await writer.flushThrough(observedThroughSequence);
      }, controller.signal, captured);
      if (runtime.active && ticket === lifetime.current) setExportState("Local archive downloaded. Open sessions remain incomplete.");
    } catch (e) {
      if (!runtime.active || ticket !== lifetime.current) return;
      if (e && typeof e === "object" && "name" in e && e.name === "AbortError") setExportState("Export cancelled.");
      else { fallbackTail(); setExportState(`Current recording recent data only · archive ${archiveFailure(e)}.`); }
    } finally { runtime.exporting = false; if (runtime.exportAbort === controller) runtime.exportAbort = null; }
  };
  const deleteLocal = async (sessionId: string) => {
    const ticket = lifetime.current;
    if (!writer || !runtime.store || sessionId === journal.sessionId || !runtime.active) return;
    try { const db = await runtime.store;
      if (!runtime.active || ticket !== lifetime.current) return;
      await db.remove({ ...writer.key, sessionId });
      const rows = await db.list(writer.key);
      if (runtime.active && ticket === lifetime.current) { setSaved({ owner: runtime, rows }); setExportState("Saved recording deleted from this device."); }
    } catch (e) { if (runtime.active && ticket === lifetime.current) setExportState(`Delete failed · ${archiveFailure(e)}.`); }
  };
  return { append, state, sessions, exportState, exportLocal, deleteLocal, currentSessionId: journal.sessionId, close: () => writer?.close() };
}
