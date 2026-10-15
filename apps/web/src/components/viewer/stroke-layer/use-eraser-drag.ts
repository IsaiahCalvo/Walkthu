import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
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

type PixelPoint = { x: number; y: number };

function pointSegmentDistance(point: PixelPoint, a: PixelPoint, b: PixelPoint) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t);
}

function segmentDistance(a: PixelPoint, b: PixelPoint, c: PixelPoint, d: PixelPoint) {
  const cross = (one: PixelPoint, two: PixelPoint, three: PixelPoint) => (two.x - one.x) * (three.y - one.y) - (two.y - one.y) * (three.x - one.x);
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) return 0;
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d), pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
}

function pointInRing(point: PixelPoint, ring: PixelPoint[]) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const a = ring[index]!, b = ring[previous]!;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Full-mark erase uses painted geometry, without selection's extra hit padding. */
export function strokeTouchesEraser({
  stroke, from, to, pageWidth, pageHeight, eraserRadiusPx, screenToPageScale,
  textBounds,
}: {
  stroke: AnnotationStroke;
  from: StrokePoint;
  to: StrokePoint;
  pageWidth: number;
  pageHeight: number;
  eraserRadiusPx: number;
  screenToPageScale: number;
  /** Rendered text-line rectangles, normalized to the page. */
  textBounds?: ReadonlyArray<StrokePointBounds>;
}): boolean {
  if (![pageWidth, pageHeight, eraserRadiusPx, screenToPageScale].every(value => Number.isFinite(value) && value > 0)) return false;
  const geometry = canonicalGeometry(stroke);
  if (!geometry || !Number.isFinite(stroke.widthPx) || stroke.widthPx <= 0 || stroke.opacity <= 0) return false;
  const pixel = (point: StrokePoint): PixelPoint => ({ x: point.xPct * pageWidth, y: point.yPct * pageHeight });
  const a = pixel(from), b = pixel(to), radius = eraserRadiusPx * screenToPageScale;
  if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) return false;
  const ringTouches = (ring: PixelPoint[]) => ring.some((point, index) => segmentDistance(a, b, point, ring[(index + 1) % ring.length]!) <= radius);
  const boxTouches = (bounds: StrokePointBounds) => {
    const ring = [
      { x: bounds.left * pageWidth, y: bounds.top * pageHeight },
      { x: bounds.right * pageWidth, y: bounds.top * pageHeight },
      { x: bounds.right * pageWidth, y: bounds.bottom * pageHeight },
      { x: bounds.left * pageWidth, y: bounds.bottom * pageHeight },
    ];
    return pointInRing(a, ring) || pointInRing(b, ring) || ringTouches(ring);
  };
  if (stroke.text) {
    // PDF callouts currently render a painted white box. Plain text only
    // counts on its measured lines, never the surrounding empty box.
    if (stroke.text.kind === "callout") {
      const bounds = strokePointBounds(strokeGeometryPoints(stroke));
      return bounds ? boxTouches(bounds) : false;
    }
    return (textBounds ?? []).some(boxTouches);
  }
  if (geometry.type === "outline") {
    return geometry.polygons.some(polygon => {
      const rings = polygon.map(ring => ring.map(pixel));
      return rings.some(ringTouches) || rings.reduce((inside, ring) => inside !== pointInRing(a, ring), false) || rings.reduce((inside, ring) => inside !== pointInRing(b, ring), false);
    });
  }
  const inkRadius = stroke.widthPx * screenToPageScale / 2;
  const dash = stroke.shape && stroke.lineStyle !== "solid" ? stroke.lineStyle : undefined;
  for (const segment of geometry.segments) {
    const points = segment.map(pixel);
    if (points.length === 1 && pointSegmentDistance(points[0]!, a, b) <= radius + inkRadius) return true;
    let offset = 0;
    for (let index = 1; index < points.length; index++) {
      const start = points[index - 1]!, end = points[index]!;
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      if (!dash) {
        if (segmentDistance(a, b, start, end) <= radius + inkRadius) return true;
      } else if (length > 0) {
        const on = dash === "dashed" ? stroke.widthPx * 4 * screenToPageScale : 0;
        const period = on + stroke.widthPx * (dash === "dashed" ? 2.5 : 2.2) * screenToPageScale;
        const at = (distance: number) => ({ x: start.x + (end.x - start.x) * distance / length, y: start.y + (end.y - start.y) * distance / length });
        for (let index = Math.floor(offset / period); index * period <= offset + length; index++) {
          const left = Math.max(0, index * period - offset), right = Math.min(length, index * period + on - offset);
          if (right >= left && segmentDistance(a, b, at(left), at(right)) <= radius + inkRadius) return true;
        }
      }
      offset += length;
    }
  }
  return false;
}
