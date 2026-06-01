import {
  pageIntersectsViewport,
  preloadIndicesForPage,
  settlePageWindow,
  type PageWindowRect,
} from "./pdf-page-window";

export type PdfPageVisibilityRefreshResult = {
  visibleIndices: Set<number>;
  preloadIndices: number[];
};

export function parsePdfPageIndex(element: Element): number | null {
  const attr = element.getAttribute("data-page-index");
  if (attr === null) return null;
  const index = Number(attr);
  return Number.isInteger(index) && index >= 0 ? index : null;
}

export function discoverPdfPageElements({
  floorId,
  root = document,
}: {
  floorId: string;
  root?: ParentNode;
}): HTMLElement[] {
  const escapedFloorId =
    typeof CSS !== "undefined" && typeof CSS.escape === "function"
      ? CSS.escape(floorId)
      : floorId.replace(/"/g, '\\"');
  return Array.from(
    root.querySelectorAll<HTMLElement>(`[data-page-key^="${escapedFloorId}:"]`),
  );
}

export function createPdfPageVisibilityRegistry() {
  const pageElements = new Map<number, HTMLElement>();
  let visibleIndices = new Set<number>();

  function register(element: HTMLElement): number | null {
    const pageIndex = parsePdfPageIndex(element);
    if (pageIndex === null) return null;
    pageElements.set(pageIndex, element);
    return pageIndex;
  }

  function unregister(elementOrPageIndex: HTMLElement | number) {
    const pageIndex =
      typeof elementOrPageIndex === "number"
        ? elementOrPageIndex
        : parsePdfPageIndex(elementOrPageIndex);
    if (pageIndex === null) return;
    if (typeof elementOrPageIndex !== "number") {
      const current = pageElements.get(pageIndex);
      if (current !== elementOrPageIndex) return;
    }
    pageElements.delete(pageIndex);
    visibleIndices.delete(pageIndex);
  }

  function refreshVisiblePages({
    viewportRect,
    totalPages,
  }: {
    viewportRect: PageWindowRect;
    totalPages: number;
  }): PdfPageVisibilityRefreshResult {
    const nextVisible = new Set<number>();
    const pagesToPreload = new Set<number>();

    for (const [pageIndex, element] of pageElements) {
      if (!pageIntersectsViewport(element.getBoundingClientRect(), viewportRect)) {
        continue;
      }
      nextVisible.add(pageIndex);
      for (const target of preloadIndicesForPage({ pageIndex, totalPages })) {
        pagesToPreload.add(target);
      }
    }

    visibleIndices = nextVisible;
    return {
      visibleIndices: new Set(visibleIndices),
      preloadIndices: [...pagesToPreload],
    };
  }

  function setPageVisible(pageIndex: number, isVisible: boolean): number[] {
    if (isVisible) visibleIndices.add(pageIndex);
    else visibleIndices.delete(pageIndex);
    return [...visibleIndices];
  }

  function getPageElement(pageIndex: number): HTMLElement | null {
    return pageElements.get(pageIndex) ?? null;
  }

  function getPageRect(pageIndex: number): PageWindowRect | null {
    return getPageElement(pageIndex)?.getBoundingClientRect() ?? null;
  }

  return {
    clear() {
      pageElements.clear();
      visibleIndices = new Set<number>();
    },
    clearVisiblePages() {
      visibleIndices = new Set<number>();
    },
    discover({ floorId, root }: { floorId: string; root?: ParentNode }) {
      const elements = discoverPdfPageElements({ floorId, root });
      for (const element of elements) register(element);
      return elements;
    },
    getPageElement,
    getPageRect,
    getRegisteredPageIndices(): number[] {
      return [...pageElements.keys()].sort((a, b) => a - b);
    },
    getVisibleIndices(): Set<number> {
      return new Set(visibleIndices);
    },
    register,
    refreshVisiblePages,
    settlePageWindow({
      totalPages,
      targetScale,
      viewportRect,
    }: {
      totalPages: number;
      targetScale: number;
      viewportRect: PageWindowRect | null;
    }) {
      return settlePageWindow({
        visibleIndices,
        totalPages,
        targetScale,
        viewportRect,
        getPageRect,
      });
    },
    setPageVisible,
    unregister,
  };
}

export type PdfPageVisibilityRegistry = ReturnType<
  typeof createPdfPageVisibilityRegistry
>;
