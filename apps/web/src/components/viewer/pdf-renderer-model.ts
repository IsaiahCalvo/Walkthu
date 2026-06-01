export const INITIAL_RENDER_PAGE_COUNT = 6;
export const SHORT_DOCUMENT_RENDER_ALL_THRESHOLD = 20;

export function initialRenderedPageIndices(): Set<number> {
  return new Set(
    Array.from({ length: INITIAL_RENDER_PAGE_COUNT }, (_, index) => index),
  );
}

export function initialPageLoadIndices(pageCount: number): number[] {
  const initialCount =
    pageCount <= SHORT_DOCUMENT_RENDER_ALL_THRESHOLD
      ? pageCount
      : Math.min(INITIAL_RENDER_PAGE_COUNT, pageCount);
  return Array.from({ length: initialCount }, (_, index) => index);
}

export function addRenderedPageIndices(
  previous: Set<number>,
  indices: Iterable<number>,
): Set<number> {
  const targets = Array.from(indices);
  if (targets.every((index) => previous.has(index))) return previous;
  const next = new Set(previous);
  for (const index of targets) next.add(index);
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
