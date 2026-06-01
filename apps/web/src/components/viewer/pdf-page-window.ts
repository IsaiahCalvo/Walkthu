export const PRELOAD_PAGE_RADIUS = 2;
export const HIGH_FIDELITY_VISIBLE_ONLY_SCALE = 8;

export type PageWindowRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export function boundedPageIndices(
  indices: Iterable<number>,
  totalPages: number,
): number[] {
  if (totalPages <= 0) return [];
  const seen = new Set<number>();
  const bounded: number[] = [];
  for (const index of indices) {
    if (!Number.isInteger(index) || index < 0 || index >= totalPages) continue;
    if (seen.has(index)) continue;
    seen.add(index);
    bounded.push(index);
  }
  return bounded;
}

export function preloadIndicesForPage({
  pageIndex,
  totalPages,
  radius = PRELOAD_PAGE_RADIUS,
}: {
  pageIndex: number;
  totalPages: number;
  radius?: number;
}): number[] {
  const targets: number[] = [];
  for (
    let target = pageIndex - radius;
    target <= pageIndex + radius;
    target += 1
  ) {
    targets.push(target);
  }
  return boundedPageIndices(targets, totalPages);
}

export function pageIntersectsViewport(
  pageRect: PageWindowRect,
  viewportRect: PageWindowRect,
): boolean {
  return (
    pageRect.right > viewportRect.left &&
    pageRect.left < viewportRect.right &&
    pageRect.bottom > viewportRect.top &&
    pageRect.top < viewportRect.bottom
  );
}

export function visiblePageArea(
  pageRect: PageWindowRect,
  viewportRect: PageWindowRect,
): number {
  const width = Math.max(
    0,
    Math.min(pageRect.right, viewportRect.right) -
      Math.max(pageRect.left, viewportRect.left),
  );
  const height = Math.max(
    0,
    Math.min(pageRect.bottom, viewportRect.bottom) -
      Math.max(pageRect.top, viewportRect.top),
  );
  return width * height;
}

export function settlePageWindow({
  visibleIndices,
  totalPages,
  targetScale,
  viewportRect,
  getPageRect,
  highFidelityVisibleOnlyScale = HIGH_FIDELITY_VISIBLE_ONLY_SCALE,
}: {
  visibleIndices: Iterable<number>;
  totalPages: number;
  targetScale: number;
  viewportRect: PageWindowRect | null;
  getPageRect: (pageIndex: number) => PageWindowRect | null;
  highFidelityVisibleOnlyScale?: number;
}): {
  targetIndices: number[];
  includeNeighbours: boolean;
  highFidelityVisibleOnly: boolean;
} {
  const candidates = boundedPageIndices(visibleIndices, totalPages);
  const visibleCandidates = candidates.length > 0 ? candidates : [0];
  const highFidelityVisibleOnly =
    targetScale >= highFidelityVisibleOnlyScale && viewportRect !== null;
  const visible = highFidelityVisibleOnly
    ? visibleCandidates
        .map((index, order) => {
          const pageRect = getPageRect(index);
          return {
            index,
            order,
            area: pageRect ? visiblePageArea(pageRect, viewportRect) : 0,
          };
        })
        .sort((a, b) => b.area - a.area || a.order - b.order)
        .slice(0, 1)
        .map((item) => item.index)
    : visibleCandidates;
  const includeNeighbours = targetScale < highFidelityVisibleOnlyScale;
  const targets = new Set<number>();
  for (const index of visible) {
    if (includeNeighbours) targets.add(index - 1);
    targets.add(index);
    if (includeNeighbours) targets.add(index + 1);
  }
  return {
    targetIndices: boundedPageIndices(targets, totalPages),
    includeNeighbours,
    highFidelityVisibleOnly,
  };
}
