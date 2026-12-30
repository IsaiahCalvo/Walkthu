// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { SurveyEngineHandle } from "@/vendor/survey-viewer";
import { createSheetDocument } from "./sheet-document";
import { nearestPageLeft, restoreRowOffset, sameSpot, turnedOffset, type KeptSheetView } from "./sheet-view-keeper";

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

  it("keeps a turned page on the same line, with its top where it was", () => {
    const view = { ...kept("b"), offset: { x: 100, y: 20 }, size: { width: 400, height: 200 } };
    expect(turnedOffset(view, sheet(["a", "b", "c"], { b: 90 }), "b")).toEqual({ x: 200, y: 20 });
    expect(turnedOffset(view, sheet(["a", "b", "c"], { b: 180 }), "b")).toEqual({ x: 100, y: 20 });
    expect(turnedOffset(view, sheet(["a", "b", "c"]), "b")).toBeNull();
  });

  it("keeps the row in its place when the page moved to another column (Double, Cover, Grid)", () => {
    const scroller = document.createElement("div");
    const page = document.createElement("div");
    page.className = "survey-pdfjs-page-div";
    page.dataset.pageNumber = "8";
    scroller.append(page);
    scroller.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
    page.getBoundingClientRect = () => new DOMRect(900 - scroller.scrollLeft, 2000 - scroller.scrollTop, 400, 300);
    const engine = { element: scroller } as unknown as SurveyEngineHandle;
    const view = { offset: { x: 380, y: 200 }, scroll: { left: 20, top: 700 } };
    restoreRowOffset(engine, 8, view, false);
    expect([scroller.scrollLeft, scroller.scrollTop]).toEqual([20, 1800]);
    // Across, the pages run sideways: the column keeps its height instead.
    restoreRowOffset(engine, 8, view, true);
    expect([scroller.scrollLeft, scroller.scrollTop]).toEqual([520, 700]);
    // The page read before is gone.
    scroller.scrollLeft = 5;
    restoreRowOffset(engine, 8, { ...view, offset: null }, false);
    expect([scroller.scrollLeft, scroller.scrollTop]).toEqual([20, 700]);
  });
});
