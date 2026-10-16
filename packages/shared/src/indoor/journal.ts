import type { IndoorDecision } from "./types";

export type IndoorJournalJson = null | boolean | number | string | IndoorJournalJson[] |
  { [key: string]: IndoorJournalJson };
export type IndoorJournalLimits = { maxEvents: number; maxBytes: number };
export type IndoorJournalDropReason = "evicted" | "serialization-failure" | "record-limit-exceeded";
export type IndoorJournalGap = { firstSequence: number; lastSequence: number; droppedEvents: number;
  reason: IndoorJournalDropReason };
type ReasonCounts = Record<IndoorJournalDropReason, number>;
export type IndoorJournalCompactedGaps = { firstSequence: number; lastSequence: number;
  droppedEvents: number; rangeCount: number; reasonCounts: ReasonCounts;
  /** Bounds can include retained events; exact old ranges were compacted to bound metadata. */
  exactRanges: false };
/** One immutable serialized append attempt; failures retain sequence/reason without invoking callers again. */
export type IndoorJournalAttempt = Readonly<{ sequence: number; serialized: string | null; bytes: number;
  reason: "retained" | "serialization-failure" | "record-limit-exceeded" }>;
export type IndoorJournalRecord = { sequence: number; rawEvent: IndoorJournalJson; decision: IndoorDecision };
export type IndoorJournalExport = {
  schemaVersion: 1; sessionId: string;
  limits: IndoorJournalLimits & { maxDepth: number; maxNodesPerRecord: number; maxGapRanges: number };
  /** Byte budget covers retained serialized records; bounded gap/counter metadata is additional. */
  byteAccounting: "utf8-json-records-excluding-export-metadata";
  counts: { attemptedEvents: number; appendedEvents: number; retainedEvents: number; retainedBytes: number;
    droppedEvents: number; evictedEvents: number; serializationFailures: number; limitExceededEvents: number };
  gaps: { compacted: IndoorJournalCompactedGaps | null; recent: IndoorJournalGap[] };
  records: IndoorJournalRecord[];
};

const DEFAULTS: IndoorJournalLimits = { maxEvents: 30_000, maxBytes: 8 * 1024 * 1024 };
const MAX_DEPTH = 32;
const MAX_NODES = 100_000;
const MAX_GAPS = 128;
const zeroReasons = (): ReasonCounts => ({ evicted: 0, "serialization-failure": 0, "record-limit-exceeded": 0 });
class SerializationFailure extends Error {}
class RecordLimitExceeded extends Error {}

/** Bound traversal before serialization; never invoke caller getters or toJSON methods. */
function snapshotJson(input: unknown, maxBytes: number): IndoorJournalJson {
  let bytes = 0;
  let nodes = 0;
  const active = new Set<object>();
  const charge = (amount: number) => {
    bytes += amount;
    if (bytes > maxBytes) throw new RecordLimitExceeded();
  };
  function stringSize(value: string) {
    charge(2);
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      if (code === 34 || code === 92) charge(2);
      else if (code < 32) charge([8, 9, 10, 12, 13].includes(code) ? 2 : 6);
      else if (code < 128) charge(1);
      else if (code < 2048) charge(2);
      else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length &&
          value.charCodeAt(i + 1) >= 0xdc00 && value.charCodeAt(i + 1) <= 0xdfff) { charge(4); i++; }
      else if (code >= 0xd800 && code <= 0xdfff) charge(6);
      else charge(3);
    }
  }
  function read(value: unknown, depth: number): IndoorJournalJson {
    if (++nodes > MAX_NODES || depth > MAX_DEPTH) throw new RecordLimitExceeded();
    if (value === null) { charge(4); return null; }
    if (typeof value === "boolean") { charge(value ? 4 : 5); return value; }
    if (typeof value === "string") { stringSize(value); return value; }
    if (typeof value === "number" && Number.isFinite(value)) { charge(JSON.stringify(value).length); return value; }
    if (typeof value !== "object" || active.has(value)) throw new SerializationFailure();
    const array = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) throw new SerializationFailure();
    if (Object.getOwnPropertySymbols(value).some(symbol => Object.prototype.propertyIsEnumerable.call(value, symbol))) {
      throw new SerializationFailure();
    }
    active.add(value);
    try {
      charge(2);
      if (array) {
        if (value.length > MAX_NODES) throw new RecordLimitExceeded();
        const result: IndoorJournalJson[] = [];
        for (let i = 0; i < value.length; i++) {
          const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
          if (!descriptor || !("value" in descriptor)) throw new SerializationFailure();
          if (i) charge(1);
          result.push(read(descriptor.value, depth + 1));
        }
        // JSON would silently discard custom array metadata; fail instead of losing provenance.
        for (const key in value) {
          if (Object.hasOwn(value, key) && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length)) throw new SerializationFailure();
        }
        return result;
      }
      const result: { [key: string]: IndoorJournalJson } = Object.create(null);
      let count = 0;
      for (const key in value) {
        if (!Object.hasOwn(value, key)) continue;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || !("value" in descriptor)) throw new SerializationFailure();
        if (count++) charge(1);
        stringSize(key); charge(1);
        result[key] = read(descriptor.value, depth + 1);
      }
      return result;
    } finally { active.delete(value); }
  }
  return read(input, 0);
}

/** Small export metadata uses the same no-getters sanitizer as source records. */
export function serializeIndoorJournalMetadata(input: unknown): { serialized: string | null; bytes: number;
  reason: "captured" | "serialization-failure" | "record-limit-exceeded" } {
  const limit = 16 * 1024;
  try { const serialized = JSON.stringify(snapshotJson(input, limit));
    const bytes = new TextEncoder().encode(serialized).length;
    if (bytes > limit) return { serialized: null, bytes: 0, reason: "record-limit-exceeded" };
    return { serialized, bytes, reason: "captured" };
  } catch (e) { return { serialized: null, bytes: 0, reason: e instanceof RecordLimitExceeded ? "record-limit-exceeded" : "serialization-failure" }; }
}

/** Local-only provenance buffer. Evictions/failures are explicit, never a continuous-trace claim. */
export class IndoorSessionJournal {
  private readonly limits: IndoorJournalLimits;
  private readonly records: { sequence: number; serialized: string; bytes: number }[] = [];
  private readonly gaps: IndoorJournalGap[] = [];
  private compacted: IndoorJournalCompactedGaps | null = null;
  private latest: IndoorJournalAttempt | null = null;
  private attempted = 0;
  private appended = 0;
  private bytes = 0;
  private readonly drops = zeroReasons();

  constructor(readonly sessionId: string, limits: Partial<IndoorJournalLimits> = {}) {
    if (typeof sessionId !== "string" || !sessionId.trim() || sessionId.length > 1024) throw new TypeError("Invalid journal session ID");
    this.limits = { maxEvents: limits.maxEvents ?? DEFAULTS.maxEvents, maxBytes: limits.maxBytes ?? DEFAULTS.maxBytes };
    if (!Number.isSafeInteger(this.limits.maxEvents) || this.limits.maxEvents <= 0 || this.limits.maxEvents > 1_000_000 ||
        !Number.isSafeInteger(this.limits.maxBytes) || this.limits.maxBytes <= 0 || this.limits.maxBytes > 64 * 1024 * 1024) {
      throw new TypeError("Invalid journal limits");
    }
  }

  private drop(sequence: number, reason: IndoorJournalDropReason) {
    this.drops[reason]++;
    this.gaps.push({ firstSequence: sequence, lastSequence: sequence, droppedEvents: 1, reason });
    this.gaps.sort((a, b) => a.firstSequence - b.firstSequence);
    for (let i = this.gaps.length - 1; i > 0; i--) {
      const a = this.gaps[i - 1], b = this.gaps[i];
      if (a.reason === b.reason && a.lastSequence + 1 === b.firstSequence) {
        a.lastSequence = b.lastSequence; a.droppedEvents += b.droppedEvents; this.gaps.splice(i, 1);
      }
    }
    while (this.gaps.length > MAX_GAPS) {
      const old = this.gaps.shift()!;
      if (!this.compacted) this.compacted = { firstSequence: old.firstSequence, lastSequence: old.lastSequence,
        droppedEvents: 0, rangeCount: 0, reasonCounts: zeroReasons(), exactRanges: false };
      this.compacted.firstSequence = Math.min(this.compacted.firstSequence, old.firstSequence);
      this.compacted.lastSequence = Math.max(this.compacted.lastSequence, old.lastSequence);
      this.compacted.droppedEvents += old.droppedEvents;
      this.compacted.rangeCount++;
      this.compacted.reasonCounts[old.reason] += old.droppedEvents;
    }
  }

  append(rawEvent: unknown, decision: IndoorDecision): { retained: boolean; sequence: number;
    reason: "retained" | "serialization-failure" | "record-limit-exceeded"; evictedEvents: number } {
    if (this.attempted === Number.MAX_SAFE_INTEGER) throw new RangeError("Journal sequence exhausted");
    const sequence = ++this.attempted;
    let serialized: string;
    try {
      serialized = JSON.stringify(snapshotJson({ sequence, rawEvent, decision }, this.limits.maxBytes));
    } catch (error) {
      const reason = error instanceof RecordLimitExceeded ? "record-limit-exceeded" : "serialization-failure";
      this.drop(sequence, reason);
      this.latest = { sequence, serialized: null, bytes: 0, reason };
      return { retained: false, sequence, reason, evictedEvents: 0 };
    }
    const bytes = new TextEncoder().encode(serialized).length;
    if (bytes > this.limits.maxBytes) {
      this.drop(sequence, "record-limit-exceeded");
      this.latest = { sequence, serialized: null, bytes: 0, reason: "record-limit-exceeded" };
      return { retained: false, sequence, reason: "record-limit-exceeded", evictedEvents: 0 };
    }
    let evictedEvents = 0;
    while (this.records.length >= this.limits.maxEvents || this.bytes + bytes > this.limits.maxBytes) {
      const old = this.records.shift()!;
      this.bytes -= old.bytes;
      this.drop(old.sequence, "evicted");
      evictedEvents++;
    }
    this.records.push({ sequence, serialized, bytes });
    this.bytes += bytes;
    this.appended++;
    this.latest = { sequence, serialized, bytes, reason: "retained" };
    return { retained: true, sequence, reason: "retained", evictedEvents };
  }

  /** O(1) capture; strings cannot alias the caller or be rewritten by ring eviction. */
  latestAttempt(): IndoorJournalAttempt | null { return this.latest ? { ...this.latest } : null; }

  export(): IndoorJournalExport {
    return { schemaVersion: 1, sessionId: this.sessionId,
      limits: { ...this.limits, maxDepth: MAX_DEPTH, maxNodesPerRecord: MAX_NODES, maxGapRanges: MAX_GAPS },
      byteAccounting: "utf8-json-records-excluding-export-metadata",
      counts: { attemptedEvents: this.attempted, appendedEvents: this.appended,
        retainedEvents: this.records.length, retainedBytes: this.bytes,
        droppedEvents: Object.values(this.drops).reduce((a, b) => a + b, 0), evictedEvents: this.drops.evicted,
        serializationFailures: this.drops["serialization-failure"], limitExceededEvents: this.drops["record-limit-exceeded"] },
      gaps: { compacted: this.compacted ? { ...this.compacted, reasonCounts: { ...this.compacted.reasonCounts } } : null,
        recent: this.gaps.map(gap => ({ ...gap })) },
      records: this.records.map(record => JSON.parse(record.serialized) as IndoorJournalRecord) };
  }
}
