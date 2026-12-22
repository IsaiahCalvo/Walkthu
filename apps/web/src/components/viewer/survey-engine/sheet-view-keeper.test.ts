import { describe, expect, it } from "vitest";
import { createSheetDocument } from "./sheet-document";
import { nearestPageLeft, sameSpot, type KeptSheetView } from "./sheet-view-keeper";

const sheet = (keys: string[], turns: Record<string, number> = {}) =>
  createSheetDocument({
    pages: keys.map((key) => ({ key, kind: "blank" as const, floorId: "f", widthPt: 100, heightPt: 100, turn: turns[key] })),
    floorDocs: new Map(),
    fingerprint: keys.join(),
  });
const kept = (pageKey: string): KeptSheetView => ({
  doc: sheet(["a", "b", "c"]), pageKey, zoomPct: 100, zoomMode: "custom", offset: { x: 0, y: 0 },
});

describe("the view kept when pages change (#723)", () => {
  it("stays on the page when it moved", () => {
    expect(nearestPageLeft(kept("c"), sheet(["c", "a", "b"]))).toBe("c");
  });

  it("goes to the page that took a deleted page's place, or the one before the last", () => {
    expect(nearestPageLeft(kept("b"), sheet(["a", "c"]))).toBe("c");
    expect(nearestPageLeft(kept("c"), sheet(["a", "b"]))).toBe("b");
    expect(nearestPageLeft(kept("a"), sheet(["b", "c"]))).toBe("b");
  });

  it("keeps the exact spot only on the same page, turned the same way", () => {
    expect(sameSpot(kept("b"), sheet(["b", "a", "c"]), "b")).toBe(true);
    expect(sameSpot(kept("b"), sheet(["a", "b", "c"], { b: 90 }), "b")).toBe(false);
    expect(sameSpot(kept("b"), sheet(["a", "c"]), "c")).toBe(false);
  });
});
