import { describe, expect, it } from "vitest";
import {
  boundedPageIndices,
  pageIntersectsViewport,
  preloadIndicesForPage,
  settlePageWindow,
  visiblePageArea,
  type PageWindowRect,
} from "./pdf-page-window";

function rect(left: number, top: number, right: number, bottom: number): PageWindowRect {
  return { left, top, right, bottom };
}

describe("PDF page window planning", () => {
  it("bounds and de-duplicates page indices", () => {
    expect(boundedPageIndices([-1, 0, 0, 2, 5, 3], 4)).toEqual([0, 2, 3]);
  });

  it("builds bounded preload windows around a page", () => {
    expect(preloadIndicesForPage({ pageIndex: 0, totalPages: 5 })).toEqual([
      0, 1, 2,
    ]);
    expect(preloadIndicesForPage({ pageIndex: 2, totalPages: 5 })).toEqual([
      0, 1, 2, 3, 4,
    ]);
    expect(preloadIndicesForPage({ pageIndex: 4, totalPages: 5 })).toEqual([
      2, 3, 4,
    ]);
  });

  it("detects viewport intersection and visible area", () => {
    const viewport = rect(0, 0, 100, 100);
    expect(pageIntersectsViewport(rect(50, 50, 150, 150), viewport)).toBe(true);
    expect(pageIntersectsViewport(rect(100, 0, 200, 100), viewport)).toBe(false);
    expect(visiblePageArea(rect(50, 25, 150, 125), viewport)).toBe(50 * 75);
  });

  it("includes neighbours below the high-fidelity visible-only scale", () => {
    const plan = settlePageWindow({
      visibleIndices: [2],
      totalPages: 6,
      targetScale: 4,
      viewportRect: null,
      getPageRect: () => null,
    });

    expect(plan).toEqual({
      targetIndices: [1, 2, 3],
      includeNeighbours: true,
      highFidelityVisibleOnly: false,
    });
  });

  it("chooses only the most visible page at high fidelity", () => {
    const viewport = rect(0, 0, 100, 100);
    const pageRects = new Map<number, PageWindowRect>([
      [1, rect(0, 0, 100, 25)],
      [2, rect(0, 0, 100, 90)],
      [3, rect(0, 90, 100, 190)],
    ]);

    const plan = settlePageWindow({
      visibleIndices: [1, 2, 3],
      totalPages: 5,
      targetScale: 8,
      viewportRect: viewport,
      getPageRect: (index) => pageRects.get(index) ?? null,
    });

    expect(plan).toEqual({
      targetIndices: [2],
      includeNeighbours: false,
      highFidelityVisibleOnly: true,
    });
  });

  it("falls back to the first page before visibility is known", () => {
    const plan = settlePageWindow({
      visibleIndices: [],
      totalPages: 3,
      targetScale: 4,
      viewportRect: null,
      getPageRect: () => null,
    });

    expect(plan.targetIndices).toEqual([0, 1]);
  });
});
