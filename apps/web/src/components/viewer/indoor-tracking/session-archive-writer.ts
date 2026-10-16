import type { IndoorJournalAttempt } from "@walkthrough/shared";
import { ARCHIVE_CAPS as C, ArchiveError, archiveDigest, archiveFailure,
  type ArchiveFailure, type ArchiveStore, type ArchiveMetadata, type ArchiveChunk, type ArchiveKey } from "./session-archive-store";

type Entry = { first: number; last: number; raw: number; text: string; bytes: number };
export type ArchiveState = { phase: "opening" | "recording" | "closed" | "failed"; reason: ArchiveFailure | null;
  offeredThrough: number; durableThrough: number; queuedEntries: number; queuedBytes: number;
  durableRawRecords: number; durableGapAttempts: number };
const size = (text: string) => new TextEncoder().encode(text).length;
function gap(first: number, last: number, reason: string): Entry {
  const text = JSON.stringify({ archiveGap: { firstSequence: first, lastSequence: last, reason } }) + "\n";
  return { first, last, raw: 0, text, bytes: size(text) };
}
/** Bounded append-attempt queue; commits are immutable chunks plus atomic prefix metadata. */
export class SessionArchiveWriter {
  private store: ArchiveStore | null = null;
  private meta: ArchiveMetadata | null = null;
  private queue: Entry[] = [];
  private queueBytes = 0;
  private pendingGap: Entry | null = null;
  private busy = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private attached = false;
  private failure: ArchiveFailure | null = null;
  private offered = 0;
  private waiters: { target: number; resolve: (m: ArchiveMetadata) => void; reject: (e: unknown) => void }[] = [];
  constructor(readonly key: ArchiveKey, readonly writerId: string) {}
  snapshot(): ArchiveState { return { phase: this.failure ? "failed" : this.meta?.footer === "closed" ? "closed" : this.meta ? "recording" : "opening",
    reason: this.failure, offeredThrough: this.offered, durableThrough: this.meta?.lastSequence ?? 0,
    queuedEntries: this.queue.length + (this.pendingGap ? 1 : 0), queuedBytes: this.queueBytes + (this.pendingGap?.bytes ?? 0),
    durableRawRecords: this.meta?.rawRecords ?? 0, durableGapAttempts: this.meta?.gapAttempts ?? 0 }; }
  attach(store: Promise<ArchiveStore>) {
    if (this.attached) return;
    this.attached = true;
    void store.then(async value => { this.store = value; this.meta = await value.create(this.key, this.writerId); this.notify(); this.schedule(); })
      .catch(error => this.fail(error));
  }
  private fail(error: unknown) { if (this.timer) clearTimeout(this.timer); this.timer = null; this.failure = archiveFailure(error); this.queue = []; this.queueBytes = 0; this.pendingGap = null; this.notify(); }
  private notify() {
    const pending = this.waiters.splice(0);
    for (const w of pending) {
      if (this.failure) w.reject(new ArchiveError(this.failure));
      else if (this.meta && this.meta.lastSequence >= w.target) w.resolve({ ...this.meta });
      else this.waiters.push(w);
    }
  }
  private push(entry: Entry): boolean {
    if (this.queue.length >= C.queueEntries || this.queueBytes + entry.bytes > C.queueBytes) return false;
    this.queue.push(entry); this.queueBytes += entry.bytes; return true;
  }
  private admitPending() { if (this.pendingGap && this.push(this.pendingGap)) this.pendingGap = null; }
  offer(attempt: IndoorJournalAttempt) {
    if (this.stopped) {
      this.failure ??= "interrupted";
      if (Number.isSafeInteger(attempt?.sequence) && attempt.sequence > this.offered) this.offered = attempt.sequence;
      this.notify(); return;
    }
    if (this.failure) return;
    if (!attempt) { this.fail(new ArchiveError("corrupt")); return; }
    const sequence = attempt.sequence;
    if ( !["retained", "serialization-failure", "record-limit-exceeded"].includes(attempt.reason) ||
        !Number.isSafeInteger(attempt.bytes) || attempt.bytes < 0 ||
        (attempt.serialized === null ? attempt.reason === "retained" :
          typeof attempt.serialized !== "string" || attempt.reason !== "retained" ||
          (attempt.serialized.length <= C.recordBytes && size(attempt.serialized) !== attempt.bytes))) {
      this.fail(new ArchiveError("corrupt")); return;
    }
    if (!Number.isSafeInteger(sequence) || sequence <= this.offered || sequence > C.sessionEvents) { this.fail(new ArchiveError(sequence > C.sessionEvents ? "capacity" : "conflict")); return; }
    if (sequence !== this.offered + 1) {
      const missing = gap(this.offered + 1, sequence - 1, "producer-missing-attempts");
      if (this.pendingGap || !this.push(missing)) this.pendingGap = gap(this.pendingGap?.first ?? missing.first, missing.last, "backpressure");
    }
    this.offered = sequence;
    this.admitPending();
    let entry: Entry;
    if (attempt.serialized === null) entry = gap(sequence, sequence, attempt.reason);
    else if (attempt.serialized.length > C.recordBytes || attempt.bytes + 1 > C.recordBytes) entry = gap(sequence, sequence, "archive-record-limit");
    else entry = { first: sequence, last: sequence, raw: 1, text: attempt.serialized + "\n", bytes: attempt.bytes + 1 };
    if (this.pendingGap || !this.push(entry)) this.pendingGap = gap(this.pendingGap?.first ?? sequence, sequence, "backpressure");
    this.schedule();
  }
  private schedule() {
    if (this.queue.length >= C.chunkEntries || this.waiters.length > 0) { this.pump(); return; }
    if (!this.timer && (this.queue.length || this.pendingGap)) this.timer = setTimeout(() => { this.timer = null; this.pump(); }, 200);
  }
  private pump() {
    if (this.busy || !this.store || !this.meta || this.failure) return;
    this.admitPending();
    if (!this.queue.length) { this.notify(); return; }
    const batch: Entry[] = []; let bytes = 0;
    while (this.queue.length && batch.length < C.chunkEntries && bytes + this.queue[0].bytes <= C.chunkBytes) {
      const e = this.queue.shift()!; batch.push(e); bytes += e.bytes; this.queueBytes -= e.bytes;
    }
    if (!batch.length) { this.fail(new ArchiveError("capacity")); return; }
    this.busy = true;
    const text = batch.map(e => e.text).join(""); const first = batch[0].first, last = batch.at(-1)!.last;
    const rawRecords = batch.reduce((sum, e) => sum + e.raw, 0);
    void archiveDigest(text).then(sha256 => this.store!.commit(this.key, this.writerId,
      { index: this.meta!.chunks, first, last, attempts: last - first + 1, rawRecords,
        gapAttempts: last - first + 1 - rawRecords, text, bytes, sha256 }))
      .then(meta => { this.meta = meta; this.busy = false; this.notify(); this.schedule(); })
      .catch(error => { this.busy = false; this.fail(error); });
  }
  flush(): Promise<ArchiveMetadata> { return this.flushThrough(this.offered); }
  flushThrough(target: number): Promise<ArchiveMetadata> {
    if (!Number.isSafeInteger(target) || target < 0 || target > this.offered) return Promise.reject(new ArchiveError("interrupted"));
    if (this.failure) return Promise.reject(new ArchiveError(this.failure));
    if (this.meta && this.meta.lastSequence >= target) return Promise.resolve({ ...this.meta });
    if (this.waiters.length >= 4) return Promise.reject(new ArchiveError("backpressure"));
    return new Promise((resolve, reject) => { this.waiters.push({ target, resolve, reject }); this.pump(); });
  }
  async close(): Promise<ArchiveMetadata> { this.stopped = true; await this.flush(); this.meta = await this.store!.finish(this.key, this.writerId); return { ...this.meta }; }
  async dispose(): Promise<void> { this.stopped = true; try { await this.flush(); } catch { /* Failed prefix remains explicitly open/unknown. */ } finally { if (this.timer) clearTimeout(this.timer); this.timer = null; this.store?.dispose(); } }
}

export type ArchiveDiagnostic = { observedThroughSequence: number; serialized: string | null;
  reason: "captured" | "not-requested" | "callback-failed" | "serialization-failure" | "record-limit-exceeded" };

/** Streaming NDJSON. Missing/corrupt chunks fail export; they cannot receive a complete footer. */
export async function* archiveLines(store: ArchiveStore, key: ArchiveKey, signal?: AbortSignal, diagnostic?: ArchiveDiagnostic): AsyncGenerator<string> {
  const current = () => { if (signal?.aborted) throw new ArchiveError("interrupted"); };
  current(); const meta = await store.metadata(key); current();
  if (meta.ownerId !== key.ownerId || meta.walkthroughId !== key.walkthroughId || meta.sessionId !== key.sessionId ||
      ![meta.chunks, meta.lastSequence, meta.rawRecords, meta.gapAttempts, meta.bytes].every(n => Number.isSafeInteger(n) && n >= 0) ||
      meta.lastSequence > C.sessionEvents || meta.chunks > meta.lastSequence || meta.bytes > C.originBytes ||
      meta.rawRecords + meta.gapAttempts !== meta.lastSequence || !["open", "closed"].includes(meta.footer)) throw new ArchiveError("corrupt");
  yield JSON.stringify({ archiveHeader: { format: "walkthu-indoor-archive-ndjson", version: 1, ...meta,
    completeness: meta.footer === "closed" ? "closed-prefix-to-validate" : "interrupted-or-recording-unknown", livePoseRestored: false } }) + "\n";
  if (diagnostic) {
    if (diagnostic.serialized !== null && (diagnostic.serialized.length > 16 * 1024 || size(diagnostic.serialized) > 16 * 1024)) throw new ArchiveError("capacity");
    yield `{ "archiveDiagnostic": { "reason": ${JSON.stringify(diagnostic.reason)}, "value": ${diagnostic.serialized ?? "null"} } }\n`;
  }
  let last = 0, bytes = 0, raws = 0, gaps = 0, diagnosticGaps = 0;
  for (let index = 0; index < meta.chunks; index++) {
    current(); const c: ArchiveChunk | undefined = await store.chunk(key, index); current();
    if (!c) throw new ArchiveError("missing-segment");
    if (typeof c.text !== "string" || c.text.length > C.chunkBytes || c.index !== index || c.first !== last + 1 || c.bytes !== size(c.text) || c.bytes > C.chunkBytes || c.sha256 !== await archiveDigest(c.text)) throw new ArchiveError("corrupt");
    current();
    const lines = c.text.split("\n"); if (lines.pop() !== "" || lines.length > C.chunkEntries) throw new ArchiveError("corrupt");
    for (const line of lines) {
      const record = JSON.parse(line);
      if (record.archiveGap) {
        const g = record.archiveGap;
        if (!Number.isSafeInteger(g.firstSequence) || !Number.isSafeInteger(g.lastSequence) || g.firstSequence !== last + 1 || g.lastSequence < g.firstSequence) throw new ArchiveError("corrupt");
        gaps += g.lastSequence - g.firstSequence + 1;
        if (diagnostic) diagnosticGaps += Math.max(0, Math.min(g.lastSequence, diagnostic.observedThroughSequence) - g.firstSequence + 1);
        last = g.lastSequence;
      } else {
        if (record.sequence !== last + 1 || !("rawEvent" in record) || !("decision" in record)) throw new ArchiveError("corrupt");
        raws++; last++;
      }
    }
    if (last !== c.last) throw new ArchiveError("corrupt");
    current(); bytes += c.bytes; yield c.text; // Exact serialized source records; no clock/frame reinterpretation.
  }
  if (last !== meta.lastSequence || bytes !== meta.bytes || raws !== meta.rawRecords || gaps !== meta.gapAttempts) throw new ArchiveError("corrupt");
  current();
  yield JSON.stringify({ archiveFooter: { throughSequence: last, rawRecords: raws, gapAttempts: gaps,
    archiveClosed: meta.footer === "closed", rawCoverage: gaps ? "gapped" : "contiguous-durable-prefix",
    capturedPrefixComplete: gaps === 0, wholeSessionComplete: false, sourceSuffixCoverage: "unknown",
    diagnosticCoverage: !diagnostic || diagnostic.reason !== "captured" ? "not-available" :
      diagnostic.observedThroughSequence > last ? "observation-outside-prefix" : diagnosticGaps ? "gapped-through-observation" : "contiguous-through-observation" } }) + "\n";
}
