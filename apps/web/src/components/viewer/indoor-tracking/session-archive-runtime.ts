import type { IndoorJournalAttempt } from "@walkthrough/shared";
import { openSessionArchive, type ArchiveKey, type ArchiveMetadata, type ArchiveStore } from "./session-archive-store";
import { SessionArchiveWriter } from "./session-archive-writer";

/** Imperative client resource. Construction is inert; only effect activation opens storage. */
export class SessionArchiveRuntime {
  private writer: SessionArchiveWriter | null = null;
  private store: Promise<ArchiveStore> | null = null;
  private generation = 0;
  private active = false;
  private exporting = false;
  private exportAbort: AbortController | null = null;
  constructor(private readonly key: ArchiveKey | null) {}
  activate(): number {
    const ticket = ++this.generation; this.active = true;
    if (this.key && !this.writer) {
      const token = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
      this.writer = new SessionArchiveWriter({ ...this.key }, token);
    }
    if (this.writer) {
      if (!this.store) {
        try { this.store = openSessionArchive(globalThis.indexedDB); }
        catch (error) { this.store = Promise.reject(error); }
      }
      this.writer.attach(this.store);
    }
    return ticket;
  }
  isCurrent(ticket: number): boolean { return this.active && this.generation === ticket; }
  retire(ticket: number): void {
    if (this.generation !== ticket) return;
    this.active = false; this.exportAbort?.abort(); this.exportAbort = null; this.exporting = false;
    // Strict Effects' second activation precedes this microtask. A real teardown
    // flushes its owned prefix but never writes a whole-session/closed footer.
    queueMicrotask(() => { if (!this.active && this.generation === ticket) void this.writer?.dispose(); });
  }
  offer(attempt: IndoorJournalAttempt): void { this.writer?.offer(attempt); }
  snapshot() { return this.writer?.snapshot() ?? null; }
  context() { return { writer: this.writer, store: this.store }; }
  list(): Promise<ArchiveMetadata[]> {
    return this.writer && this.store ? this.store.then(db => db.list(this.writer!.key)) : Promise.resolve([]);
  }
  beginExport(): { ticket: number; controller: AbortController } | null {
    if (!this.active || this.exporting) return null;
    this.exporting = true; const controller = new AbortController(); this.exportAbort = controller;
    return { ticket: this.generation, controller };
  }
  finishExport(controller: AbortController): void {
    if (this.exportAbort === controller) { this.exportAbort = null; this.exporting = false; }
  }
  currentTicket(): number { return this.generation; }
  close() { return this.writer?.close(); }
}
