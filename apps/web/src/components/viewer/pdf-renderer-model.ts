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

export function bumpPageBaseScales(
  previous: Record<number, number>,
  indices: Iterable<number>,
  targetScale: number,
  initialBaseScale: number,
): Record<number, number> {
  const nextTarget = Math.max(initialBaseScale, targetScale);
  let changed = false;
  const next = { ...previous };
  for (const index of indices) {
    const current = next[index] ?? initialBaseScale;
    if (nextTarget > current) {
      next[index] = nextTarget;
      changed = true;
    }
  }
  return changed ? next : previous;
}
