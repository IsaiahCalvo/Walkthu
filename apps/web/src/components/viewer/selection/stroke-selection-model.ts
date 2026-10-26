import {lineCurvePoints} from '../stroke-layer/line-edit-model';
import {
  canonicalGeometry,
  type CanonicalAnnotationStroke,
  type CanonicalStrokeGeometry,
} from "../stroke-layer/geometry-eraser";

export const MAX_TRANSFORM_POINTS = 10_000;

export type SelectionBBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type StrokeTransform =
  | { kind: "move"; dx: number; dy: number }
  | {
      kind: "resize";
      anchorX: number;
      anchorY: number;
      scaleX: number;
      scaleY: number;
    }
  | { kind: "rotate"; angleDeg: number; cx: number; cy: number };

type PixelPoint = { x: number; y: number };

export function selectionBBox(
  stroke: CanonicalAnnotationStroke,
  pageWidth: number,
  pageHeight: number,
  screenToPageScale = 1,
): SelectionBBox | null {
  const points = pixelPoints(stroke, pageWidth, pageHeight);
  if (!points) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  if (!finitePositive(screenToPageScale)) return null;
  const padding =
    canonicalGeometry(stroke)?.type === "outline"
      ? 0
      : (stroke.widthPx / 2) * screenToPageScale;
  return {
    left: left - padding,
    top: top - padding,
    width: right - left + padding * 2,
    height: bottom - top + padding * 2,
  };
}

export function transformStroke(
  stroke: CanonicalAnnotationStroke,
  transform: StrokeTransform,
  pageWidth: number,
  pageHeight: number,
): CanonicalAnnotationStroke | null {
  const points = pixelPoints(stroke, pageWidth, pageHeight);
  if (!points || !validTransform(transform)) return null;
  const geometry = canonicalGeometry(stroke);
  if (!geometry) return null;
  const nextGeometry = transformGeometry(
    geometry,
    transform,
    pageWidth,
    pageHeight,
  );
  if (!nextGeometry) return null;
  const mirror =
    nextGeometry.type === "centerline"
      ? nextGeometry.segments[0]
      : nextGeometry.polygons[0]?.[0];
  if (!mirror) return null;
  let shape=stroke.shape;
  if(shape?.midpoint){const p=applyTransform({x:shape.midpoint.xPct*pageWidth,y:shape.midpoint.yPct*pageHeight},transform),midpoint={xPct:round6(p.x/pageWidth),yPct:round6(p.y/pageHeight)};if(!isUnitPoint(midpoint))return null;shape={...shape,midpoint};}
  return { ...stroke, ...(shape?{shape}:{}), points: mirror, geometry: nextGeometry };
}

export function transformGeometry(
  geometry: CanonicalStrokeGeometry,
  transform: StrokeTransform,
  pageWidth: number,
  pageHeight: number,
): CanonicalStrokeGeometry | null {
  const transformPoints = (
    source: ReadonlyArray<{ xPct: number; yPct: number }>,
  ) => {
    const output = source.map((point) => {
      const next = applyTransform(
        { x: point.xPct * pageWidth, y: point.yPct * pageHeight },
        transform,
      );
      return {
        xPct: round6(next.x / pageWidth),
        yPct: round6(next.y / pageHeight),
      };
    });
    return output.every(isUnitPoint) ? output : null;
  };
  if (geometry.type === "centerline") {
    const segments = geometry.segments.map(transformPoints);
    return segments.every(Boolean)
      ? {
          type: "centerline",
          segments: segments as NonNullable<(typeof segments)[number]>[],
        }
      : null;
  }
  const polygons: Array<Array<Array<{ xPct: number; yPct: number }>>> = [];
  for (const polygon of geometry.polygons) {
    const nextPolygon = polygon.map(transformPoints);
    if (!nextPolygon.every(Boolean)) return null;
    polygons.push(nextPolygon as Array<Array<{ xPct: number; yPct: number }>>);
  }
  return { type: "outline", polygons };
}

export function applyTransform(
  point: PixelPoint,
  transform: StrokeTransform,
): PixelPoint {
  if (transform.kind === "move") {
    return { x: point.x + transform.dx, y: point.y + transform.dy };
  }
  if (transform.kind === "resize") {
    return {
      x: transform.anchorX + (point.x - transform.anchorX) * transform.scaleX,
      y: transform.anchorY + (point.y - transform.anchorY) * transform.scaleY,
    };
  }
  const radians = (transform.angleDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point.x - transform.cx;
  const dy = point.y - transform.cy;
  return {
    x: transform.cx + dx * cos - dy * sin,
    y: transform.cy + dx * sin + dy * cos,
  };
}

function pixelPoints(
  stroke: CanonicalAnnotationStroke,
  pageWidth: number,
  pageHeight: number,
): PixelPoint[] | null {
  if (
    !stroke ||
    !finitePositive(pageWidth) ||
    !finitePositive(pageHeight) ||
    !finitePositive(stroke.widthPx)
  ) {
    return null;
  }
  const geometry = canonicalGeometry(stroke);
  if (!geometry) return null;
  const source =
    geometry.type === "centerline"
      ? geometry.segments.flat()
      : geometry.polygons.flat(2);
  if (source.length === 0 || source.length > MAX_TRANSFORM_POINTS) return null;
  const curve=lineCurvePoints(stroke,pageWidth,pageHeight);
  if(curve)return curve;
  const result: PixelPoint[] = [];
  for (const point of source) {
    if (!isUnitPoint(point)) return null;
    result.push({ x: point.xPct * pageWidth, y: point.yPct * pageHeight });
  }
  return result;
}

function validTransform(transform: StrokeTransform): boolean {
  return Object.values(transform).every(
    (value) => typeof value !== "number" || Number.isFinite(value),
  );
}

function finitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function isUnitPoint(point: { xPct: number; yPct: number }): boolean {
  return (
    Number.isFinite(point.xPct) &&
    Number.isFinite(point.yPct) &&
    point.xPct >= 0 &&
    point.xPct <= 1 &&
    point.yPct >= 0 &&
    point.yPct <= 1
  );
}
