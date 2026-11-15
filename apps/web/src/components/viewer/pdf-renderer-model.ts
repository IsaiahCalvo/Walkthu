export const INITIAL_RENDER_PAGE_COUNT = 1;

export function initialRenderedPageIndices(): Set<number> {
  return new Set(
    Array.from({ length: INITIAL_RENDER_PAGE_COUNT }, (_, index) => index),
  );
}

export function initialPageLoadIndices(pageCount: number): number[] {
  const initialCount = Math.min(INITIAL_RENDER_PAGE_COUNT, pageCount);
  return Array.from({ length: initialCount }, (_, index) => index);
}

export function replaceRenderedPageIndices(
  previous: Set<number>,
  indices: Iterable<number>,
): Set<number> {
  const next = new Set(indices);
  if (
    next.size === previous.size &&
    [...next].every((index) => previous.has(index))
  ) {
    return previous;
  }
  return next;
}

/**
 * Raster targets for the mounted page window. A page already in the window
 * only moves up (zooming out keeps its sharper drawing); a page that joins
 * takes the current target, and pages that left the window are forgotten so
 * they come back at the zoom they are seen at, not the deepest one visited.
 */
export function bumpPageBaseScales(
  previous: Record<number, number>,
  indices: Iterable<number>,
  targetScale: number,
  minBaseScale: number,
): Record<number, number> {
  const nextTarget = Math.max(minBaseScale, targetScale);
  const window = new Set(indices);
  let changed = false;
  const next: Record<number, number> = {};
  for (const [key, value] of Object.entries(previous)) {
    if (window.has(Number(key))) next[Number(key)] = value;
    else changed = true;
  }
  for (const index of window) {
    const current = next[index];
    if (current === undefined || nextTarget > current) {
      next[index] = nextTarget;
      changed = true;
    }
  }
  return changed ? next : previous;
}
