"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { serializeIndoorJournalMetadata, type IndoorDecision, type IndoorSessionJournal } from "@walkthrough/shared";
import { ArchiveError, archiveFailure, validArchiveScope, type ArchiveScope, type ArchiveMetadata } from "./session-archive-store";
import type { ArchiveState, ArchiveDiagnostic } from "./session-archive-writer";
import { browserArchiveSaveEnvironment, saveArchive } from "./session-archive-export";
import { SessionArchiveRuntime } from "./session-archive-runtime";

export function useSessionArchive({ scope, journal, diagnostic }: { scope?: ArchiveScope; journal: IndoorSessionJournal;
  diagnostic?: () => { queryAtSessionMs: number; snapshot: unknown } }) {
  const owner = scope?.ownerId, walkthrough = scope?.walkthroughId, readOnly = scope?.readOnly;
  const runtime = useMemo(() => new SessionArchiveRuntime(typeof owner === "string" && typeof walkthrough === "string" &&
    validArchiveScope({ ownerId: owner, walkthroughId: walkthrough }) && !readOnly ?
      { ownerId: owner, walkthroughId: walkthrough, sessionId: journal.sessionId } : null), [owner, walkthrough, readOnly, journal]);
  const [observed, setObserved] = useState<{ owner: SessionArchiveRuntime; value: ArchiveState | null } | null>(null);
  const state = observed?.owner === runtime ? observed.value : null;
  const [saved, setSaved] = useState<{ owner: SessionArchiveRuntime; rows: ArchiveMetadata[] } | null>(null);
  const sessions = saved?.owner === runtime ? saved.rows : [];
  const [exportStatus, setExportStatus] = useState<{ owner: SessionArchiveRuntime; value: string } | null>(null);
  const exportState = exportStatus?.owner === runtime ? exportStatus.value : null;
  useEffect(() => {
    const ticket = runtime.activate();
    const refresh = () => { if (runtime.isCurrent(ticket)) setObserved({ owner: runtime, value: runtime.snapshot() }); };
    queueMicrotask(refresh);
    const timer = setInterval(refresh, 500);
    void runtime.list().then(rows => { if (runtime.isCurrent(ticket)) setSaved({ owner: runtime, rows }); }).catch(() => {});
    return () => { clearInterval(timer); runtime.retire(ticket); };
  }, [runtime]);
  const append = useCallback((raw: unknown, decision: IndoorDecision) => {
    const result = journal.append(raw, decision); const attempt = journal.latestAttempt();
    if (attempt) runtime.offer(attempt);
    return result;
  }, [journal, runtime]);
  const exportLocal = async (sessionId: string | undefined, fallbackTail: () => void) => {
    const operation = runtime.beginExport(); if (!operation) return;
    const { ticket, controller } = operation;
    setExportStatus({ owner: runtime, value: "Preparing local recording…" });
    // Synchronous click observation, before the first await/native picker. Never EOF time.
    const observedThroughSequence = journal.latestAttempt()?.sequence ?? 0;
    let captured: ArchiveDiagnostic = { observedThroughSequence, serialized: null, reason: "not-requested" };
    if ((!sessionId || sessionId === journal.sessionId) && diagnostic && runtime.isCurrent(ticket)) {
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
      const { writer, store } = runtime.context();
      if (!writer || !store) throw new ArchiveError("unsupported");
      await saveArchive(store, { ...writer.key, sessionId: sessionId ?? journal.sessionId }, browserArchiveSaveEnvironment(), async () => {
        if (!runtime.isCurrent(ticket)) throw new ArchiveError("interrupted");
        if (!sessionId || sessionId === journal.sessionId) await writer.flushThrough(observedThroughSequence);
      }, controller.signal, captured);
      if (runtime.isCurrent(ticket)) setExportStatus({ owner: runtime, value: "Local archive downloaded. Open sessions remain incomplete." });
    } catch (e) {
      if (!runtime.isCurrent(ticket)) return;
      if (e && typeof e === "object" && "name" in e && e.name === "AbortError") setExportStatus({ owner: runtime, value: "Export cancelled." });
      else { fallbackTail(); setExportStatus({ owner: runtime, value: `Current recording recent data only · archive ${archiveFailure(e)}.` }); }
    } finally { runtime.finishExport(controller); }
  };
  const deleteLocal = async (sessionId: string) => {
    const ticket = runtime.currentTicket(), { writer, store } = runtime.context();
    if (!writer || !store || sessionId === journal.sessionId || !runtime.isCurrent(ticket)) return;
    try { const db = await store;
      if (!runtime.isCurrent(ticket)) return;
      await db.remove({ ...writer.key, sessionId });
      const rows = await db.list(writer.key);
      if (runtime.isCurrent(ticket)) { setSaved({ owner: runtime, rows }); setExportStatus({ owner: runtime, value: "Saved recording deleted from this device." }); }
    } catch (e) { if (runtime.isCurrent(ticket)) setExportStatus({ owner: runtime, value: `Delete failed · ${archiveFailure(e)}.` }); }
  };
  return { append, state, sessions, exportState, exportLocal, deleteLocal, currentSessionId: journal.sessionId, close: () => runtime.close() };
}
