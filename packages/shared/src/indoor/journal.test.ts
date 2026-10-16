import { describe, expect, it, vi } from "vitest";
import { IndoorSessionJournal, serializeIndoorJournalMetadata, type IndoorJournalJson } from "./journal";
import type { IndoorDecision } from "./types";

const decision = (accepted = true): IndoorDecision => ({ accepted, reason: accepted ? "accepted" : "invalid-event",
  eventId: "synthetic-event", receivedSessionMs: 12,
  clock: { id: "native", epoch: "epoch-one", value: "9007199254740993001", unit: "ns",
    semantics: "prediction", mappedSessionMs: 20, mappingErrorMs: 1 } });
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

describe("bounded local source journal", () => {
  it("retains full source and callback metadata including rejected-event receipts", () => {
    const journal = new IndoorSessionJournal("synthetic-session");
    const raw = { kind: "provider-pose", clock: decision().clock,
      pose: { frameId: "source-frame", frameEpoch: "reset-2", xM: 2 },
      webXR: { animationFrameCallbackTimeMs: 9, predictedDisplayTimeMs: 20, receiptPerformanceMs: 12,
        nativeBuildId: null, qualification: "conditional" } };
    expect(journal.append(raw, decision(false))).toMatchObject({ retained: true, sequence: 1, reason: "retained" });
    const output = journal.export();
    expect(output.records[0]).toEqual({ sequence: 1, rawEvent: raw, decision: decision(false) });
    expect(output.limits).toMatchObject({ maxEvents: 30_000, maxBytes: 8 * 1024 * 1024 });
    expect(output.counts).toMatchObject({ attemptedEvents: 1, appendedEvents: 1, retainedEvents: 1,
      retainedBytes: bytes(output.records[0]), droppedEvents: 0, serializationFailures: 0 });
    expect(output.byteAccounting).toBe("utf8-json-records-excluding-export-metadata");
  });

  it("exposes one immutable serialized attempt including failures without exporting the ring", () => {
    const journal = new IndoorSessionJournal("archive-producer", { maxEvents: 1 });
    expect(journal.latestAttempt()).toBeNull();
    const raw = { source: { clock: "9007199254740993001", frame: "exact" } };
    journal.append(raw, decision()); const first = journal.latestAttempt()!;
    raw.source.frame = "changed";
    expect(JSON.parse(first.serialized!).rawEvent.source.frame).toBe("exact");
    expect(first.bytes).toBe(new TextEncoder().encode(first.serialized!).length);
    journal.append(undefined, decision(false));
    expect(journal.latestAttempt()).toMatchObject({ sequence: 2, serialized: null, bytes: 0, reason: "serialization-failure" });
    journal.append({ source: "third" }, decision());
    expect(journal.latestAttempt()?.sequence).toBe(3);
    expect(JSON.parse(first.serialized!).sequence).toBe(1);
    const altered = journal.latestAttempt() as { sequence: number }; altered.sequence = 999;
    expect(journal.latestAttempt()?.sequence).toBe(3);
  });

  it("bounds export diagnostic metadata without invoking accessors or manufacturing unavailable fields", () => {
    const getter = vi.fn(() => "hidden");
    expect(serializeIndoorJournalMetadata(Object.defineProperty({}, "private", { enumerable: true, get: getter })).reason).toBe("serialization-failure");
    expect(getter).not.toHaveBeenCalled();
    expect(serializeIndoorJournalMetadata({ text: "x".repeat(20_000) }).reason).toBe("record-limit-exceeded");
    const input = { observedThroughSequence: 2, queryAtSessionMs: 10, snapshot: { position: null, acquisition: null } };
    const result = serializeIndoorJournalMetadata(input); input.snapshot.position = null;
    expect(JSON.parse(result.serialized!)).toEqual(input); expect(result.reason).toBe("captured");
  });

  it("caller mutations and earlier exports cannot rewrite the retained raw event or decision", () => {
    const raw = { metadata: { frameEpoch: "original" }, values: [1, 2, 3] };
    const receipt = decision();
    const journal = new IndoorSessionJournal("mutation");
    journal.append(raw, receipt);
    raw.metadata.frameEpoch = "changed";
    raw.values[0] = 999;
    receipt.clock!.epoch = "changed";
    const first = journal.export();
    (first.records[0].rawEvent as { metadata: { frameEpoch: string } }).metadata.frameEpoch = "export mutation";
    first.records[0].decision.clock!.epoch = "export mutation";
    first.limits.maxEvents = 1;
    const second = journal.export();
    expect(second.records[0].rawEvent).toEqual({ metadata: { frameEpoch: "original" }, values: [1, 2, 3] });
    expect(second.records[0].decision.clock?.epoch).toBe("epoch-one");
    expect(second.limits.maxEvents).toBe(30_000);
  });

  it("evicts oldest records under event capacity and retains an exact dropped prefix", () => {
    const journal = new IndoorSessionJournal("count-bound", { maxEvents: 2 });
    for (let i = 0; i < 4; i++) journal.append({ syntheticIndex: i }, decision());
    const output = journal.export();
    expect(output.records.map(record => record.sequence)).toEqual([3, 4]);
    expect(output.gaps.recent).toEqual([{ firstSequence: 1, lastSequence: 2, droppedEvents: 2, reason: "evicted" }]);
    expect(output.counts).toMatchObject({ attemptedEvents: 4, appendedEvents: 4, retainedEvents: 2,
      droppedEvents: 2, evictedEvents: 2 });
  });

  it("enforces actual UTF8 JSON record bytes including escaped controls and Unicode", () => {
    const raw = { text: "A\n\"\\\u0000é中😀\ud800", "😀": "é" };
    const first = { sequence: 1, rawEvent: raw, decision: decision() };
    const size = bytes(first);
    const exact = new IndoorSessionJournal("exact-bytes", { maxBytes: size });
    expect(exact.append(raw, decision()).retained).toBe(true);
    expect(exact.export().counts.retainedBytes).toBe(size);
    expect(exact.append(raw, decision())).toMatchObject({ retained: true, evictedEvents: 1 });
    const small = new IndoorSessionJournal("too-small", { maxBytes: size - 1 });
    expect(small.append(raw, decision()).reason).toBe("record-limit-exceeded");
    expect(small.export().counts.retainedBytes).toBe(0);
  });

  it("oversized or invalid packets do not evict already retained evidence", () => {
    const journal = new IndoorSessionJournal("failed-append", { maxBytes: 1024 });
    journal.append({ source: "first" }, decision());
    expect(journal.append({ text: "x".repeat(100_000) }, decision()).reason).toBe("record-limit-exceeded");
    const cyclic: { loop?: unknown } = {}; cyclic.loop = cyclic;
    expect(journal.append(cyclic, decision()).reason).toBe("serialization-failure");
    const output = journal.export();
    expect(output.records.map(record => record.sequence)).toEqual([1]);
    expect(output.counts).toMatchObject({ attemptedEvents: 3, retainedEvents: 1, evictedEvents: 0,
      droppedEvents: 2, serializationFailures: 1, limitExceededEvents: 1 });
    expect(output.gaps.recent.map(gap => gap.reason)).toEqual(["record-limit-exceeded", "serialization-failure"]);
  });

  it("does not call toJSON or enumerable accessors, including array element accessors", () => {
    const getter = vi.fn(() => "secret");
    const toJSON = vi.fn(() => ({ hidden: "replacement" }));
    const object = Object.defineProperty({}, "hidden", { enumerable: true, get: getter });
    const array = Object.defineProperty([1], "0", { enumerable: true, get: getter });
    const journal = new IndoorSessionJournal("no-callers");
    for (const raw of [object, array, { toJSON }]) expect(journal.append(raw, decision()).retained).toBe(false);
    expect(getter).not.toHaveBeenCalled();
    expect(toJSON).not.toHaveBeenCalled();
    expect(journal.export().counts.serializationFailures).toBe(3);
  });

  it("rejects nonJSON values and nonfinite arithmetic rather than silently changing raw provenance", () => {
    const sparse = new Array(3);
    const extra = [1] as number[] & { extra?: string }; extra.extra = "metadata";
    const fakeIndex = [] as unknown as Record<string, unknown>; fakeIndex["4294967295"] = "metadata";
    const symbol = { [Symbol("source")]: 1 };
    const journal = new IndoorSessionJournal("invalid-values");
    const invalid: unknown[] = [undefined, NaN, Infinity, -Infinity, 1n, () => {}, Symbol("source"),
      new Date(0), new Map(), sparse, extra, fakeIndex, symbol];
    for (const raw of invalid) expect(journal.append(raw, decision()).reason).toBe("serialization-failure");
    expect(journal.export().counts.serializationFailures).toBe(invalid.length);
    expect(journal.export().records).toEqual([]);
  });

  it("bounds nested traversal and enormous arrays before JSON serialization", () => {
    let raw: unknown = null;
    for (let i = 0; i < 5000; i++) raw = { next: raw };
    const journal = new IndoorSessionJournal("structure-bounds");
    expect(() => journal.append(raw, decision())).not.toThrow();
    expect(journal.append(new Array(10_000_000), decision()).reason).toBe("record-limit-exceeded");
    expect(journal.export().counts.limitExceededEvents).toBe(2);
    expect(journal.export().counts.serializationFailures).toBe(0);
  });

  it("permits repeated acyclic metadata and inert prototype-like JSON keys", () => {
    const shared = { epoch: "same" };
    const raw = JSON.parse('{"__proto__":{"polluted":true},"constructor":"metadata"}') as Record<string, unknown>;
    raw.a = shared; raw.b = shared;
    const journal = new IndoorSessionJournal("safe-keys");
    expect(journal.append(raw, decision()).retained).toBe(true);
    expect(journal.export().records[0].rawEvent).toEqual(raw);
    expect(Object.prototype).not.toHaveProperty("polluted");
  });

  it("retains exact gap accounting even after bounded range metadata compaction", () => {
    const journal = new IndoorSessionJournal("gap-bound");
    for (let i = 0; i < 350; i++) journal.append(i % 2 ? { synthetic: i } : undefined, decision());
    const output = journal.export();
    expect(output.gaps.recent).toHaveLength(128);
    expect(output.gaps.compacted).toMatchObject({ droppedEvents: 47, rangeCount: 47, exactRanges: false,
      reasonCounts: { "serialization-failure": 47, evicted: 0, "record-limit-exceeded": 0 } });
    const accounted = output.gaps.recent.reduce((sum, gap) => sum + gap.droppedEvents, 0) + output.gaps.compacted!.droppedEvents;
    expect(accounted).toBe(output.counts.droppedEvents);
    expect(output.counts.retainedEvents + output.counts.droppedEvents).toBe(output.counts.attemptedEvents);
    output.gaps.compacted!.reasonCounts.evicted = 999;
    output.gaps.recent[0].firstSequence = 999;
    expect(journal.export().gaps.compacted!.reasonCounts.evicted).toBe(0);
    expect(journal.export().gaps.recent[0].firstSequence).not.toBe(999);
  });

  it("keeps count and byte bounds independent while exposing every eviction", () => {
    const journal = new IndoorSessionJournal("combined", { maxEvents: 3, maxBytes: 1200 });
    for (let i = 0; i < 50; i++) journal.append({ text: "x".repeat(i % 2 ? 300 : 10) }, decision());
    const output = journal.export();
    expect(output.counts.retainedEvents).toBeLessThanOrEqual(3);
    expect(output.counts.retainedBytes).toBeLessThanOrEqual(1200);
    expect(output.records.reduce((sum, record) => sum + bytes(record), 0)).toBe(output.counts.retainedBytes);
    expect(output.counts.retainedEvents + output.counts.droppedEvents).toBe(50);
    expect(output.gaps.recent.reduce((sum, gap) => sum + gap.droppedEvents, 0)).toBe(output.counts.evictedEvents);
  });

  it("rejects invalid capacities and ignores unrelated constructor metadata", () => {
    for (const limits of [{ maxEvents: 0 }, { maxEvents: NaN }, { maxEvents: 1_000_001 },
      { maxBytes: 0 }, { maxBytes: Infinity }, { maxBytes: 64 * 1024 * 1024 + 1 }]) {
      expect(() => new IndoorSessionJournal("session", limits)).toThrow(TypeError);
    }
    expect(() => new IndoorSessionJournal(" ")).toThrow(TypeError);
    const journal = new IndoorSessionJournal("session", { maxEvents: 1, ignored: "metadata" } as { maxEvents: number });
    expect(journal.export().limits).not.toHaveProperty("ignored");
    expect(journal.append(null as IndoorJournalJson, decision()).retained).toBe(true);
  });
});
