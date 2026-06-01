// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPdfPageVisibilityRegistry,
  discoverPdfPageElements,
  parsePdfPageIndex,
} from "./pdf-page-visibility-registry";
import type { PageWindowRect } from "./pdf-page-window";

function rect(left: number, top: number, right: number, bottom: number): PageWindowRect {
  return { left, top, right, bottom };
}

function pageElement({
  floorId = "floor-1",
  pageIndex,
  pageRect = rect(0, 0, 100, 100),
}: {
  floorId?: string;
  pageIndex: number;
  pageRect?: PageWindowRect;
}): HTMLElement {
  const element = document.createElement("div");
  element.dataset.pageKey = `${floorId}:${pageIndex}`;
  element.dataset.pageIndex = String(pageIndex);
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    ...pageRect,
    width: pageRect.right - pageRect.left,
    height: pageRect.bottom - pageRect.top,
    x: pageRect.left,
    y: pageRect.top,
    toJSON: () => ({}),
  } as DOMRect);
  document.body.appendChild(element);
  return element;
}

describe("PDF page visibility registry", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("parses, registers, looks up, and unregisters page elements", () => {
    const registry = createPdfPageVisibilityRegistry();
    const first = pageElement({ pageIndex: 0 });
    const second = pageElement({ pageIndex: 1 });
    const invalid = document.createElement("div");
    invalid.dataset.pageIndex = "nope";

    expect(parsePdfPageIndex(first)).toBe(0);
    expect(parsePdfPageIndex(invalid)).toBeNull();
    expect(registry.register(first)).toBe(0);
    expect(registry.register(second)).toBe(1);
    expect(registry.register(invalid)).toBeNull();
    expect(registry.getRegisteredPageIndices()).toEqual([0, 1]);
    expect(registry.getPageElement(1)).toBe(second);

    registry.unregister(first);
    expect(registry.getRegisteredPageIndices()).toEqual([1]);
    registry.unregister(1);
    expect(registry.getRegisteredPageIndices()).toEqual([]);
  });

  it("discovers only page elements for the requested floor", () => {
    pageElement({ floorId: "floor-1", pageIndex: 0 });
    pageElement({ floorId: "floor-1", pageIndex: 1 });
    pageElement({ floorId: "floor-2", pageIndex: 0 });

    const registry = createPdfPageVisibilityRegistry();
    const discovered = registry.discover({ floorId: "floor-1" });

    expect(discovered).toHaveLength(2);
    expect(discoverPdfPageElements({ floorId: "floor-2" })).toHaveLength(1);
    expect(registry.getRegisteredPageIndices()).toEqual([0, 1]);
  });

  it("refreshes visible pages and returns near-visible preload targets", () => {
    const registry = createPdfPageVisibilityRegistry();
    registry.register(pageElement({ pageIndex: 0, pageRect: rect(0, 0, 100, 100) }));
    registry.register(pageElement({ pageIndex: 1, pageRect: rect(0, 90, 100, 190) }));
    registry.register(pageElement({ pageIndex: 4, pageRect: rect(0, 250, 100, 350) }));

    const result = registry.refreshVisiblePages({
      viewportRect: rect(0, 0, 100, 120),
      totalPages: 5,
    });

    expect([...result.visibleIndices]).toEqual([0, 1]);
    expect(result.preloadIndices).toEqual([0, 1, 2, 3]);
    expect([...registry.getVisibleIndices()]).toEqual([0, 1]);
  });

  it("uses registered page rects for high-fidelity settle planning", () => {
    const registry = createPdfPageVisibilityRegistry();
    registry.register(pageElement({ pageIndex: 1, pageRect: rect(0, 0, 100, 30) }));
    registry.register(pageElement({ pageIndex: 2, pageRect: rect(0, 0, 100, 90) }));
    registry.setPageVisible(1, true);
    registry.setPageVisible(2, true);

    const plan = registry.settlePageWindow({
      totalPages: 4,
      targetScale: 8,
      viewportRect: rect(0, 0, 100, 100),
    });

    expect(plan.targetIndices).toEqual([2]);
    expect(plan.highFidelityVisibleOnly).toBe(true);
  });
});
