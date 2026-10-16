/** Original Walkthu local archive implementation. No network or live-pose restore. */
export type ArchiveScope = { ownerId: string; walkthroughId: string; readOnly?: boolean };
export type ArchiveKey = ArchiveScope & { sessionId: string };
export type ArchiveFailure = "unsupported" | "denied" | "blocked" | "quota" | "aborted" | "backpressure" |
  "capacity" | "conflict" | "corrupt" | "missing-segment" | "interrupted" | "failed";
export class ArchiveError extends Error {
  constructor(readonly reason: ArchiveFailure) { super(`Local archive ${reason}`); this.name = "ArchiveError"; }
}
export type ArchiveChunk = { index: number; first: number; last: number; attempts: number; rawRecords: number;
  gapAttempts: number; bytes: number; text: string; sha256: string };
export type ArchiveMetadata = { schema: 1; ownerId: string; walkthroughId: string; sessionId: string;
  writer: string; createdAtReceiptUnixMs: number; updatedAtReceiptUnixMs: number;
  chunks: number; lastSequence: number; rawRecords: number; gapAttempts: number; bytes: number;
  /** Missing closed footer after reload is interrupted/unknown, never complete. */
  footer: "open" | "closed" };
export type ArchiveStore = {
  create(key: ArchiveKey, writer: string): Promise<ArchiveMetadata>;
  commit(key: ArchiveKey, writer: string, chunk: ArchiveChunk): Promise<ArchiveMetadata>;
  finish(key: ArchiveKey, writer: string): Promise<ArchiveMetadata>;
  metadata(key: ArchiveKey): Promise<ArchiveMetadata>;
  list(scope: ArchiveScope): Promise<ArchiveMetadata[]>;
  chunk(key: ArchiveKey, index: number): Promise<ArchiveChunk | undefined>;
  remove(key: ArchiveKey): Promise<void>;
  dispose(): void;
};
export const ARCHIVE_CAPS = Object.freeze({ originBytes: 256 * 1024 * 1024, sessions: 16,
  sessionEvents: 300_000, recordBytes: 256 * 1024, chunkBytes: 256 * 1024, chunkEntries: 64,
  queueBytes: 2 * 1024 * 1024, queueEntries: 512, transactionMs: 5000, compressedExportBytes: 32 * 1024 * 1024,
  plainExportBytes: 16 * 1024 * 1024 });
export function validArchiveScope(scope: ArchiveScope | undefined): scope is ArchiveScope {
  return !!scope && [scope.ownerId, scope.walkthroughId].every(x => typeof x === "string" && x.trim().length > 0 && x.length <= 256);
}
export function archiveFailure(error: unknown): ArchiveFailure {
  if (error instanceof ArchiveError) return error.reason;
  const name = error && typeof error === "object" && "name" in error ? error.name : null;
  return name === "QuotaExceededError" ? "quota" : name === "SecurityError" || name === "NotAllowedError" ? "denied" :
    name === "AbortError" ? "aborted" : "failed";
}
export async function archiveDigest(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, "0")).join("");
}
const id = (key: ArchiveKey) => JSON.stringify([key.ownerId, key.walkthroughId, key.sessionId]);
const utf8 = (value: string) => new TextEncoder().encode(value).length;
function validateKey(key: ArchiveKey) {
  if (!validArchiveScope(key) || typeof key.sessionId !== "string" || !key.sessionId.trim() || key.sessionId.length > 1024 || key.readOnly) {
    throw new ArchiveError("denied");
  }
}
/** Connections are explicitly created in a client effect, never at module import/render. */
export async function openSessionArchive(factory: IDBFactory | undefined, name = "walkthu-indoor-archive-v1"): Promise<ArchiveStore> {
  if (!factory) throw new ArchiveError("unsupported");
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const request = factory.open(name, 1);
    const timer = setTimeout(() => { settled = true; reject(new ArchiveError("blocked")); }, ARCHIVE_CAPS.transactionMs);
    request.onupgradeneeded = () => { if (settled) { request.transaction?.abort(); return; } for (const store of ["sessions", "chunks", "budget"]) request.result.createObjectStore(store); };
    request.onerror = () => { clearTimeout(timer); settled = true; reject(request.error); };
    request.onblocked = () => { clearTimeout(timer); settled = true; reject(new ArchiveError("blocked")); };
    request.onsuccess = () => { clearTimeout(timer); if (settled) request.result.close(); else { settled = true; resolve(request.result); } };
  });
  db.onversionchange = () => db.close();
  let disposed = false;
  function transact<T>(names: string[], mode: IDBTransactionMode, action: (tx: IDBTransaction, set: (value: T) => void, fail: (e: unknown) => void) => void): Promise<T> {
    if (disposed) return Promise.reject(new ArchiveError("interrupted"));
    return new Promise((resolve, reject) => {
      let tx: IDBTransaction; let value: T; let problem: unknown;
      try { tx = db.transaction(names, mode); } catch (e) { reject(e); return; }
      const fail = (e: unknown) => { problem = e; try { tx.abort(); } catch { /* Already terminal. */ } };
      const timer = setTimeout(() => fail(new ArchiveError("aborted")), ARCHIVE_CAPS.transactionMs);
      tx.oncomplete = () => { clearTimeout(timer); resolve(value); };
      tx.onabort = () => { clearTimeout(timer); reject(problem ?? tx.error ?? new ArchiveError("aborted")); };
      tx.onerror = () => { problem ??= tx.error; };
      try { action(tx, next => { value = next; }, fail); } catch (e) { fail(e); }
    });
  }
  function getMeta(tx: IDBTransaction, key: ArchiveKey, yes: (m: ArchiveMetadata) => void, fail: (e: unknown) => void) {
    const req = tx.objectStore("sessions").get(id(key));
    req.onsuccess = () => { try { if (!req.result) fail(new ArchiveError("missing-segment")); else yes(req.result as ArchiveMetadata); } catch (e) { fail(e); } };
  }
  return {
    async create(key, writer) {
      key = { ...key }; validateKey(key);
      if (!writer || writer.length > 256) throw new ArchiveError("denied");
      return transact(["sessions", "budget"], "readwrite", (tx, set, fail) => {
        const sessions = tx.objectStore("sessions"); const exists = sessions.get(id(key));
        exists.onsuccess = () => { try {
          if (exists.result) { fail(new ArchiveError("conflict")); return; }
          const budget = tx.objectStore("budget").get("origin");
          budget.onsuccess = () => { try {
            const b = budget.result ?? { bytes: 0, sessions: 0 };
            if (b.sessions >= ARCHIVE_CAPS.sessions) { fail(new ArchiveError("capacity")); return; }
            const now = Date.now(); const m: ArchiveMetadata = { schema: 1, ownerId: key.ownerId, walkthroughId: key.walkthroughId,
              sessionId: key.sessionId, writer, createdAtReceiptUnixMs: now, updatedAtReceiptUnixMs: now,
              chunks: 0, lastSequence: 0, rawRecords: 0, gapAttempts: 0, bytes: 0, footer: "open" };
            sessions.add(m, id(key)); tx.objectStore("budget").put({ ...b, sessions: b.sessions + 1 }, "origin"); set(m);
          } catch (e) { fail(e); } };
        } catch (e) { fail(e); } };
      });
    },
    async commit(key, writer, chunk) {
      key = { ...key }; validateKey(key);
      chunk = { ...chunk };
      if (![chunk.index, chunk.first, chunk.last, chunk.attempts, chunk.rawRecords, chunk.gapAttempts, chunk.bytes].every(Number.isSafeInteger) ||
          chunk.index < 0 || chunk.first < 1 || chunk.last < chunk.first || chunk.attempts !== chunk.last - chunk.first + 1 ||
          chunk.rawRecords < 0 || chunk.gapAttempts < 0 || chunk.rawRecords + chunk.gapAttempts !== chunk.attempts ||
          chunk.bytes !== utf8(chunk.text) || chunk.bytes > ARCHIVE_CAPS.chunkBytes || chunk.sha256 !== await archiveDigest(chunk.text)) throw new ArchiveError("corrupt");
      return transact(["sessions", "chunks", "budget"], "readwrite", (tx, set, fail) => getMeta(tx, key, m => {
        if (m.writer !== writer || m.footer !== "open" || m.chunks !== chunk.index || m.lastSequence + 1 !== chunk.first) { fail(new ArchiveError("conflict")); return; }
        const req = tx.objectStore("budget").get("origin");
        req.onsuccess = () => { try {
          const b = req.result;
          if (!b || b.bytes + chunk.bytes > ARCHIVE_CAPS.originBytes || chunk.last > ARCHIVE_CAPS.sessionEvents) { fail(new ArchiveError("capacity")); return; }
          const next = { ...m, chunks: m.chunks + 1, lastSequence: chunk.last, rawRecords: m.rawRecords + chunk.rawRecords,
            gapAttempts: m.gapAttempts + chunk.gapAttempts, bytes: m.bytes + chunk.bytes, updatedAtReceiptUnixMs: Date.now() };
          tx.objectStore("chunks").add(chunk, [id(key), chunk.index]); tx.objectStore("sessions").put(next, id(key));
          tx.objectStore("budget").put({ ...b, bytes: b.bytes + chunk.bytes }, "origin"); set(next);
        } catch (e) { fail(e); } };
      }, fail));
    },
    finish(key, writer) { key = { ...key }; validateKey(key); return transact(["sessions"], "readwrite", (tx, set, fail) => getMeta(tx, key, m => {
      if (m.writer !== writer) { fail(new ArchiveError("conflict")); return; }
      const next = { ...m, footer: "closed" as const, updatedAtReceiptUnixMs: Date.now() }; tx.objectStore("sessions").put(next, id(key)); set(next);
    }, fail)); },
    metadata(key) { key = { ...key }; return transact(["sessions"], "readonly", (tx, set, fail) => getMeta(tx, key, set, fail)); },
    list(scope) { if (!validArchiveScope(scope)) return Promise.reject(new ArchiveError("denied")); return transact(["sessions"], "readonly", (tx, set) => {
      // Origin session count is hard-bounded; this cursor never loads trace chunks.
      const rows: ArchiveMetadata[] = []; const req = tx.objectStore("sessions").openCursor();
      req.onsuccess = () => { const cursor = req.result; if (!cursor) { set(rows); return; }
        const m = cursor.value as ArchiveMetadata; if (m.ownerId === scope.ownerId && m.walkthroughId === scope.walkthroughId) rows.push(m); cursor.continue(); };
    }); },
    chunk(key, index) { key = { ...key }; return transact(["chunks"], "readonly", (tx, set) => { const req = tx.objectStore("chunks").get([id(key), index]); req.onsuccess = () => set(req.result); }); },
    async remove(key) { key = { ...key }; validateKey(key); return transact(["sessions", "chunks", "budget"], "readwrite", (tx, set, fail) => getMeta(tx, key, m => {
      const req = tx.objectStore("budget").get("origin");
      req.onsuccess = () => { try { const b = req.result;
        if (!b || b.bytes < m.bytes || b.sessions < 1) { fail(new ArchiveError("corrupt")); return; }
        tx.objectStore("chunks").delete(IDBKeyRange.bound([id(key), 0], [id(key), Number.MAX_SAFE_INTEGER]));
        tx.objectStore("sessions").delete(id(key));
        tx.objectStore("budget").put({ bytes: b.bytes - m.bytes, sessions: b.sessions - 1 }, "origin"); set(undefined);
      } catch (e) { fail(e); } };
    }, fail)); },
    dispose() { disposed = true; db.close(); },
  };
}
