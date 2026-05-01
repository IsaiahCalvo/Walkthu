import { describe, it, expect } from "vitest";
import { findActiveRangeAt } from "./playback-range";
import type { AudioRangeRecord } from "@/lib/walkthroughs";

function range(
  id: string,
  start: number,
  end: number | null,
  nodeId = "n1",
): AudioRangeRecord {
  return {
    id,
    recording_id: "r1",
    node_id: nodeId,
    start_ms: start,
    end_ms: end,
    duration_ms: end === null ? null : end - start,
  };
}

describe("findActiveRangeAt", () => {
  it("returns null for empty list", () => {
    expect(findActiveRangeAt(500, [])).toBeNull();
  });

  it("returns the range that contains the playhead", () => {
    const r = range("a", 1000, 2000);
    expect(findActiveRangeAt(1500, [r])).toBe(r);
  });

  it("returns null when playhead is before all ranges", () => {
    const r = range("a", 1000, 2000);
    expect(findActiveRangeAt(0, [r])).toBeNull();
  });

  it("returns null when playhead is after a closed range (end_ms exclusive)", () => {
    const r = range("a", 1000, 2000);
    // Exactly at end_ms is OUTSIDE the window — adjacent ranges must not double-match.
    expect(findActiveRangeAt(2000, [r])).toBeNull();
    expect(findActiveRangeAt(2500, [r])).toBeNull();
  });

  it("matches inclusively at start_ms", () => {
    const r = range("a", 1000, 2000);
    expect(findActiveRangeAt(1000, [r])).toBe(r);
  });

  it("matches an open-ended range (end_ms === null) when start_ms <= playhead", () => {
    const r = range("a", 1000, null);
    expect(findActiveRangeAt(1000, [r])).toBe(r);
    expect(findActiveRangeAt(99_999_999, [r])).toBe(r);
    expect(findActiveRangeAt(500, [r])).toBeNull();
  });

  it("returns the EARLIEST start_ms when ranges overlap", () => {
    const earlier = range("earlier", 500, 3000);
    const later = range("later", 1000, 2500);
    // Both contain t=1500; helper picks the one with smaller start_ms.
    expect(findActiveRangeAt(1500, [later, earlier])).toBe(earlier);
    expect(findActiveRangeAt(1500, [earlier, later])).toBe(earlier);
  });

  it("returns null for invalid playheadMs (negative / NaN)", () => {
    const r = range("a", 0, 1000);
    expect(findActiveRangeAt(-1, [r])).toBeNull();
    expect(findActiveRangeAt(Number.NaN, [r])).toBeNull();
  });
});
