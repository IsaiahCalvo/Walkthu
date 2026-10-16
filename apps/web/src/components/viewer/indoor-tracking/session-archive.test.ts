import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IndoorSessionJournal, type IndoorDecision } from "@walkthrough/shared";
import { ARCHIVE_CAPS as C, ArchiveError, archiveDigest, openSessionArchive, type ArchiveStore, type ArchiveChunk } from "./session-archive-store";
import { SessionArchiveWriter, archiveLines } from "./session-archive-writer";
import { collectArchive, saveArchive } from "./session-archive-export";

const key = { ownerId: "authored-owner", walkthroughId: "authored-building", sessionId: "authored-session" };
const decision = (n: number): IndoorDecision => ({ accepted: n % 11 !== 0, reason: n % 11 ? "accepted" : "authored-rejection",
  eventId: `authored-${n}`, receivedSessionMs: n * 10, clock: { id: "unmapped-source", epoch: "source-one", value: `${9007199254740993000n + BigInt(n)}`,
    unit: "ns", semantics: "acquisition", mappedSessionMs: null, mappingErrorMs: null } });
const raw = (n: number) => ({ kind: "authored-motion", source: { intervalMs: 10, rawTimestampMs: n * 10, frame: null,
  acquisitionTimeNs: null, clockMapping: null, acceleration: { x: n % 97 / 97, y: 0.2, z: -0.3 },
  rotationRateDegreesPerSecond: { alpha: 0, beta: n % 17 / 17, gamma: 0 }, calibration: null } });
function offer(w: SessionArchiveWriter, j: IndoorSessionJournal, n: number, value: unknown = raw(n)) { j.append(value, decision(n)); w.offer(j.latestAttempt()!); }
const text = async (db: ArchiveStore, k = key) => { let result = ""; for await (const part of archiveLines(db, k)) result += part; return result; };
beforeEach(() => { vi.stubGlobal("crypto", webcrypto); });

describe("bounded browser-local durable archive (authored IndexedDB protocol, no hardware)", () => {
  it("preserves exact sanitized records and rejected decisions after connection reload, never live pose restoration", async () => {
    const factory = new IDBFactory(); const db = await openSessionArchive(factory); const w = new SessionArchiveWriter(key, "one"); w.attach(Promise.resolve(db));
    const j = new IndoorSessionJournal(key.sessionId, { maxEvents: 1 });
    offer(w, j, 1); const first = j.latestAttempt()!.serialized!;
    offer(w, j, 2, undefined); offer(w, j, 3);
    await w.close(); db.dispose();
    const reopened = await openSessionArchive(factory); const out = await text(reopened);
    expect(out.split("\n")).toContain(first);
    const lines = out.trim().split("\n").map(x => JSON.parse(x));
    expect(lines[2]).toMatchObject({ archiveGap: { firstSequence: 2, lastSequence: 2, reason: "serialization-failure" } });
    expect(lines.at(-1)).toMatchObject({ archiveFooter: { throughSequence: 3, rawRecords: 2, gapAttempts: 1, wholeSessionComplete: false } });
    expect(lines[0].archiveHeader.livePoseRestored).toBe(false);
    expect((await reopened.list({ ownerId: "other-owner", walkthroughId: key.walkthroughId }))).toEqual([]);
    expect((await reopened.list(key))[0]).not.toHaveProperty("records"); reopened.dispose();
  });

  it("keeps a crash/unclosed prefix explicitly unknown even without any observed gap", async () => {
    const db = await openSessionArchive(new IDBFactory()); const w = new SessionArchiveWriter(key, "one"); w.attach(Promise.resolve(db));
    const j = new IndoorSessionJournal(key.sessionId); offer(w, j, 1); await w.flush();
    const lines = (await text(db)).trim().split("\n").map(x => JSON.parse(x));
    expect(lines[0].archiveHeader.completeness).toBe("interrupted-or-recording-unknown");
    expect(lines.at(-1).archiveFooter).toMatchObject({ sessionClosed: false, wholeSessionComplete: false }); await w.dispose();
  });

  it("detects absent/corrupt segments, never emits a success footer or a successful partial download", async () => {
    const db = await openSessionArchive(new IDBFactory()); const w = new SessionArchiveWriter(key, "one"); w.attach(Promise.resolve(db));
    offer(w, new IndoorSessionJournal(key.sessionId), 1); await w.close();
    const missing = { ...db, chunk: async () => undefined };
    await expect(text(missing)).rejects.toMatchObject({ reason: "missing-segment" });
    const corrupt = { ...db, chunk: async () => ({ ...(await db.chunk(key, 0))!, text: "changed" }) };
    await expect(text(corrupt)).rejects.toMatchObject({ reason: "corrupt" });
    const download = vi.fn(); await expect(saveArchive(missing, key, { download })).rejects.toMatchObject({ reason: "missing-segment" });
    expect(download).not.toHaveBeenCalled(); db.dispose();
  });

  it("rejects concurrent session writers and does not overwrite the first durable prefix", async () => {
    const db = await openSessionArchive(new IDBFactory()); await db.create(key, "first");
    await expect(db.create(key, "second")).rejects.toMatchObject({ reason: "conflict" });
    const str = JSON.stringify({ sequence: 1, rawEvent: raw(1), decision: decision(1) }) + "\n";
    const c: ArchiveChunk = { index: 0, first: 1, last: 1, attempts: 1, rawRecords: 1, gapAttempts: 0,
      text: str, bytes: new TextEncoder().encode(str).length, sha256: await archiveDigest(str) };
    await expect(db.commit(key, "second", c)).rejects.toMatchObject({ reason: "conflict" });
    await db.commit(key, "first", c);
    await expect(db.commit(key, "first", c)).rejects.toMatchObject({ reason: "conflict" });
    expect((await db.metadata(key)).lastSequence).toBe(1); db.dispose();
  });

  it("bounds pending queues and stores explicit backpressure/missed-attempt gaps", async () => {
    const db = await openSessionArchive(new IDBFactory()); const w = new SessionArchiveWriter(key, "one"); const j = new IndoorSessionJournal(key.sessionId, { maxEvents: 1 });
    for (let n = 1; n <= 2000; n++) offer(w, j, n);
    expect(w.snapshot().queuedEntries).toBeLessThanOrEqual(C.queueEntries + 1);
    expect(w.snapshot().queuedBytes).toBeLessThan(C.queueBytes + 1024);
    w.attach(Promise.resolve(db)); await w.close();
    expect((await db.metadata(key)).gapAttempts).toBeGreaterThan(0);
    expect((await text(db))).toContain('"reason":"backpressure"');
    expect((await db.metadata(key)).lastSequence).toBe(2000); db.dispose();
  });

  it.each(["quota", "denied", "blocked", "aborted", "interrupted"] as const)("preserves %s failure and refuses false close", async reason => {
    const db = await openSessionArchive(new IDBFactory()); const broken = { ...db, commit: async () => { throw new ArchiveError(reason); } };
    const w = new SessionArchiveWriter(key, "one"); w.attach(Promise.resolve(broken)); offer(w, new IndoorSessionJournal(key.sessionId), 1);
    await expect(w.close()).rejects.toMatchObject({ reason }); expect(w.snapshot()).toMatchObject({ phase: "failed", reason });
    expect((await db.metadata(key)).footer).toBe("open"); db.dispose();
  });

  it("refuses unsupported/readonly scopes and hard session/event/record capacity without auto-deletion", async () => {
    await expect(openSessionArchive(undefined)).rejects.toMatchObject({ reason: "unsupported" });
    const db = await openSessionArchive(new IDBFactory()); await expect(db.create({ ...key, readOnly: true }, "one")).rejects.toMatchObject({ reason: "denied" });
    for (let n = 0; n < C.sessions; n++) await db.create({ ...key, sessionId: `${n}` }, "one");
    await expect(db.create({ ...key, sessionId: "overflow" }, "one")).rejects.toMatchObject({ reason: "capacity" });
    expect(await db.list(key)).toHaveLength(C.sessions); db.dispose();
  });

  it("captures a missed producer prefix and an archive-specific large-record gap independently of ring eviction", async () => {
    const db = await openSessionArchive(new IDBFactory()); const w = new SessionArchiveWriter(key, "one"); w.attach(Promise.resolve(db));
    const j = new IndoorSessionJournal(key.sessionId, { maxEvents: 1 });
    j.append(raw(1), decision(1)); j.append(raw(2), decision(2)); w.offer(j.latestAttempt()!);
    offer(w, j, 3, { authoredLarge: "x".repeat(C.recordBytes) }); await w.close();
    const output = await text(db); expect(output).toContain('"reason":"producer-missing-attempts"');
    expect(output).toContain('"reason":"archive-record-limit"');
    expect((await db.metadata(key))).toMatchObject({ lastSequence: 3, rawRecords: 1, gapAttempts: 2 }); db.dispose();
  });

  it("caps compressed/plain output collection and aborts a streaming sink on missing data", async () => {
    await expect(collectArchive(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(8)); c.close(); } }), 7)).rejects.toMatchObject({ reason: "capacity" });
    const db = await openSessionArchive(new IDBFactory()); const w = new SessionArchiveWriter(key, "one"); w.attach(Promise.resolve(db)); offer(w, new IndoorSessionJournal(key.sessionId), 1); await w.close();
    const sink = { write: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
    await expect(saveArchive({ ...db, chunk: async () => undefined }, key, { pickFile: async () => sink, download: vi.fn() })).rejects.toMatchObject({ reason: "missing-segment" });
    expect(sink.abort).toHaveBeenCalledOnce(); expect(sink.close).not.toHaveBeenCalled(); db.dispose();
  });

  it("archives a declared30min100Hz authored stream beyond the tiny ring with exact prefix/counts", async () => {
    const db = await openSessionArchive(new IDBFactory()); const w = new SessionArchiveWriter(key, "one"); w.attach(Promise.resolve(db));
    const journal = new IndoorSessionJournal(key.sessionId, { maxEvents: 8 }); const total = 30 * 60 * 100;
    let first = "", last = "";
    for (let n = 1; n <= total; n++) {
      offer(w, journal, n); if (n === 1) first = journal.latestAttempt()!.serialized!; if (n === total) last = journal.latestAttempt()!.serialized!;
      // Logical10ms source cadence, not wall-clock sleep, background delivery or speed qualification.
      if (n % C.chunkEntries === 0) await w.flush();
    }
    const meta = await w.close(); expect(meta).toMatchObject({ lastSequence: total, rawRecords: total, gapAttempts: 0, footer: "closed" });
    expect(meta.bytes).toBeLessThan(C.originBytes); expect(journal.export().records).toHaveLength(8);
    expect(journal.export().counts.evictedEvents).toBe(total - 8); // Ring evictions are not archive gaps.
    const head = await db.chunk(key, 0); const tail = await db.chunk(key, meta.chunks - 1);
    expect(head!.text.split("\n")[0]).toBe(first); expect(tail!.text.trim().split("\n").at(-1)).toBe(last);
    let records = 0, footer: unknown;
    for await (const part of archiveLines(db, key)) {
      if (part.startsWith('{"archiveFooter"')) footer = JSON.parse(part).archiveFooter;
      else if (!part.startsWith('{"archiveHeader"')) records += part.trim().split("\n").length;
    }
    expect(records).toBe(total); expect(footer).toMatchObject({ wholeSessionComplete: true, throughSequence: total }); db.dispose();
  }, 45_000);
});
