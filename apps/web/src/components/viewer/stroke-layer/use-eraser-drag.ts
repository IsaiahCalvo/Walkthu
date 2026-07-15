import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { StrokePoint } from "./stroke-path";
import {
  canonicalGeometry,
  MAX_ERASER_SAMPLES,
  strokeGeometryPoints,
  type CanonicalAnnotationStroke,
} from "./geometry-eraser";

export type StrokePointBounds = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export type AppendPartialEraserSampleResult =
  | { kind: "accepted"; points: StrokePoint[] }
  | { kind: "rejected"; reason: "budget-exceeded" };

export type PartialEraserDrag = {
  points: StrokePoint[];
  rejected: boolean;
};

export function beginPartialEraserDrag(point: StrokePoint): PartialEraserDrag {
  return { points: [point], rejected: false };
}

export function advancePartialEraserDrag(
  drag: PartialEraserDrag,
  point: StrokePoint,
): PartialEraserDrag {
  if (drag.rejected) return drag;
  const appended = appendPartialEraserSample(drag.points, point);
  return appended.kind === "accepted"
    ? { points: appended.points, rejected: false }
    : { points: drag.points, rejected: true };
}

export function appendPartialEraserSample(
  samples: ReadonlyArray<StrokePoint>,
  point: StrokePoint,
): AppendPartialEraserSampleResult {
  if (samples.length >= MAX_ERASER_SAMPLES) {
    return { kind: "rejected", reason: "budget-exceeded" };
  }
  return { kind: "accepted", points: [...samples, point] };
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

export function isPartialErasePageWithinBudget(
  annotations: ReadonlyArray<Pick<AnnotationRecord, "stroke">>,
): boolean {
  if (annotations.length > 256) return false;
  let pointCount = 0;
  for (const annotation of annotations) {
    const points = strokeGeometryPoints(annotation.stroke);
    if (points.length === 0) return false;
    pointCount += points.length;
    if (pointCount > 20_000) return false;
  }
  return true;
}

export function strokeIntersectsEraserBounds(
  stroke: CanonicalAnnotationStroke,
  eraser: StrokePointBounds,
  xPadding: number,
  yPadding: number,
): boolean {
  const bounds = strokePointBounds(strokeGeometryPoints(stroke));
  if (!bounds) return false;
  return !(
    bounds.right < eraser.left - xPadding ||
    bounds.left > eraser.right + xPadding ||
    bounds.bottom < eraser.top - yPadding ||
    bounds.top > eraser.bottom + yPadding
  );
}

export function strokeInkPaddingPx(stroke: CanonicalAnnotationStroke): number {
  return canonicalGeometry(stroke)?.type === "outline" ? 0 : stroke.widthPx / 2;
}
