import type { StrokePoint } from "./stroke-path";
import {
  canonicalGeometry,
  type CanonicalAnnotationStroke,
} from "./geometry-eraser";

export type StrokePointBounds = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export type PartialEraserDrag = { points: StrokePoint[] };

export function beginPartialEraserDrag(point: StrokePoint): PartialEraserDrag {
  return { points: [point] };
}

export function advancePartialEraserDrag(
  drag: PartialEraserDrag,
  point: StrokePoint,
): PartialEraserDrag {
  return { points: [...drag.points, point] };
}

export function strokePointBounds(
  points: ReadonlyArray<StrokePoint>,
): StrokePointBounds | null {
  if (points.length === 0) return null;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    if (!Number.isFinite(point.xPct) || !Number.isFinite(point.yPct))
      return null;
    left = Math.min(left, point.xPct);
    right = Math.max(right, point.xPct);
    top = Math.min(top, point.yPct);
    bottom = Math.max(bottom, point.yPct);
  }
  return { left, right, top, bottom };
}

export function strokeInkPaddingPx(stroke: CanonicalAnnotationStroke): number {
  return canonicalGeometry(stroke)?.type === "outline" ? 0 : stroke.widthPx / 2;
}
