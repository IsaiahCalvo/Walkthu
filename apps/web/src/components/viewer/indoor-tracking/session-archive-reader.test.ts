import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
const require = createRequire(import.meta.url);
const { parseArchiveBytes } = require("../../../../../../scripts/session-archive-browser-reader.cjs") as { parseArchiveBytes(bytes: Buffer, options?: { requireDiagnostic: boolean }): {
  events: { sequence: number }[]; snapshot: unknown; archiveCompatibility: { partial: boolean; archiveThrough: number; diagnosticThrough: number; excludedLaterRows: number } } };
const packet = (gap = false) => [
  { archiveHeader: { format: "walkthu-indoor-archive-ndjson", version: 1, sessionId: "authored", lastSequence: 2 } },
  { archiveDiagnostic: { reason: "captured", value: { observedThroughSequence: 1, queryAtSessionMs: 10,
    snapshot: { sessionId: "authored", atSessionMs: 10, authoredActualState: "captured-at-click" } } } },
  gap ? { archiveGap: { firstSequence: 1, lastSequence: 1, reason: "authored-gap" } } : { sequence: 1, rawEvent: { clock: "9007199254740993001" }, decision: { accepted: false } },
  { sequence: 2, rawEvent: { later: true }, decision: { accepted: true } },
  { archiveFooter: { throughSequence: 2, rawRecords: gap ? 1 : 2, gapAttempts: gap ? 1 : 0, diagnosticCoverage: gap ? "gapped-through-observation" : "contiguous-through-observation" } },
].map(x => JSON.stringify(x)).join("\n") + "\n";
describe("bounded fixture reader preserves actualM snapshot vs later archiveN", () => {
  it.each([false, true])("reads format magicgzip=%j and explicitly excludes later rows", gzip => {
    const bytes = Buffer.from(packet()); const result = parseArchiveBytes(gzip ? gzipSync(bytes) : bytes);
    expect(result.events.map(e => e.sequence)).toEqual([1]);
    expect(result.snapshot).toMatchObject({ authoredActualState: "captured-at-click", atSessionMs: 10 });
    expect(result.archiveCompatibility).toMatchObject({ archiveThrough: 2, diagnosticThrough: 1, excludedLaterRows: 1 });
  });
  it("refuses gaps withinM rather than manufacturing a snapshot from later rows", () => {
    expect(() => parseArchiveBytes(Buffer.from(packet(true)))).toThrow("prefix contains gaps");
  });
  it.each([undefined, 2])("retains minified/pretty legacy compatibility but marks every tail fallback partial (indent=%j)", indent => {
    const result = parseArchiveBytes(Buffer.from(JSON.stringify({ format: "walkthu-indoor-session/v1", events: [], snapshot: { actual: true } }, null, indent)));
    expect(result.archiveCompatibility.partial).toBe(true); expect(result.snapshot).toEqual({ actual: true });
  });
  it("rejects oversized decompression and source records before fixture assertions", () => {
    expect(() => parseArchiveBytes(gzipSync(Buffer.alloc(16 * 1024 * 1024 + 1, 32)))).toThrow();
    expect(() => parseArchiveBytes(Buffer.from(packet().replace('"later":true', '"later":"' + "x".repeat(256 * 1024) + '"')))).toThrow("record exceeds bound");
  });
  it("refuses truncation, query mismatches and absent actual diagnostics", () => {
    expect(() => parseArchiveBytes(Buffer.from(packet().split("\n").slice(0, 4).join("\n")))).toThrow("footer");
    expect(() => parseArchiveBytes(Buffer.from(packet().replace('"atSessionMs":10', '"atSessionMs":11')))).toThrow("query mismatch");
    expect(() => parseArchiveBytes(Buffer.from(packet().replace('"reason":"captured"', '"reason":"callback-failed"')))).toThrow("snapshot unavailable");
  });
  it("requires explicit historical mode and preserves snapshot absence without live reconstruction", () => {
    const historical = packet().replace('"reason":"captured"', '"reason":"not-requested"').replace('"contiguous-through-observation"', '"not-available"');
    expect(() => parseArchiveBytes(Buffer.from(historical))).toThrow("snapshot unavailable");
    const result = parseArchiveBytes(Buffer.from(historical), { requireDiagnostic: false });
    expect(result.snapshot).toBeNull(); expect(result.events.map(e => e.sequence)).toEqual([1, 2]);
    expect(result.archiveCompatibility).toMatchObject({ partial: true, diagnosticThrough: null, excludedLaterRows: 0 });
  });
});
