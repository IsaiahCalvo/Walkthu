type QuadPoint = { xPct: number; yPct: number };
type TextMarkupQuad = readonly [QuadPoint, QuadPoint, QuadPoint, QuadPoint] | QuadPoint[];

export type TextMarkupHoverStroke = {
  textMarkup?: {
    quads: readonly TextMarkupQuad[];
  } | null;
};

function pointInQuad(quad: TextMarkupQuad, point: QuadPoint): boolean {
  const xs = quad.map((corner) => corner.xPct);
  const ys = quad.map((corner) => corner.yPct);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return point.xPct >= minX && point.xPct <= maxX && point.yPct >= minY && point.yPct <= maxY;
}

/** Topmost text annotation covering this page-percent point, or null. */
export function textMarkupIdAtPercent(
  annotations: ReadonlyArray<{ id: string; stroke: TextMarkupHoverStroke }>,
  point: QuadPoint,
): string | null {
  for (let index = annotations.length - 1; index >= 0; index -= 1) {
    const annotation = annotations[index];
    const quads = annotation?.stroke.textMarkup?.quads;
    if (!quads?.length) continue;
    if (quads.some((quad) => pointInQuad(quad, point))) return annotation.id;
  }
  return null;
}
