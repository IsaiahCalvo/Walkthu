import { visibleLineSegments } from "@/lib/markup-geometry/line-curve";
import { variableWidthPolygon } from "@/lib/markup-geometry/pen-types";
import {
  diff,
  intersection,
  union,
  type Geometry as MartinezGeometry,
  type MultiPolygon,
  type Polygon,
  type Position,
  type Ring,
} from "martinez-polygon-clipping";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { StrokePoint } from "./stroke-path";

// martinez-polygon-clipping 0.8.1 is MIT licensed. Boolean operations stay
// bounded here because malformed or adversarial geometry can be expensive.
export const MAX_ERASER_SAMPLES = 512;
export const MAX_STROKE_POINTS = 10_000;
export const MAX_STROKE_SEGMENTS = 64;
export const MAX_STROKE_POLYGONS = 32;
export const MAX_STROKE_RINGS = 128;
export const MAX_RINGS_PER_POLYGON = 32;
export const MAX_RING_VERTICES = 4_096;
const MAX_ERASER_CIRCLES = 512;
const MAX_GEOMETRY_WORK = 8_000_000;
const CIRCLE_VERTICES = 16;
const EPSILON = 1e-7;
const MIN_AREA_PX2 = 1e-5;

export type CanonicalStrokeGeometry =
  | { type: "centerline"; segments: StrokePoint[][] }
  | { type: "outline"; polygons: StrokePoint[][][] };

export type CanonicalAnnotationStroke = AnnotationStroke & {
  geometry?: CanonicalStrokeGeometry;
};

export type StrokeGeometry = Omit<AnnotationStroke, "points"> & {
  /** Back-compat mirror. Canonical consumers use geometry. */
  points: StrokePoint[];
  geometry: CanonicalStrokeGeometry;
};

export type EraseStrokeResult =
  | { kind: "unchanged" }
  | { kind: "deleted" }
  | { kind: "updated"; geometry: StrokeGeometry }
  | {
      kind: "rejected";
      reason: "invalid-stroke" | "budget-exceeded" | "clipping-failed";
    };

type PixelPoint = { x: number; y: number };

export function visibleGeometry(stroke: CanonicalAnnotationStroke | StrokeGeometry) {
  const geometry = canonicalGeometry(stroke);
  if (geometry?.type !== "centerline" || !stroke.shape?.midpoint) return geometry;
  return { type: "centerline" as const, segments: visibleLineSegments(geometry.segments, stroke.shape.midpoint) };
}

export function strokeSegments(
  stroke: AnnotationStroke | StrokeGeometry,
): StrokePoint[][] {
  const geometry = visibleGeometry(stroke);
  return geometry?.type === "centerline" ? geometry.segments : [];
}

export function strokeGeometryPoints(
  stroke: CanonicalAnnotationStroke | StrokeGeometry,
): StrokePoint[] {
  const geometry = visibleGeometry(stroke);
  if (!geometry) return [];
  return geometry.type === "centerline"
    ? geometry.segments.flat()
    : geometry.polygons.flat(2);
}

export function outlineGeometryToSvgPath(
  polygons: ReadonlyArray<ReadonlyArray<ReadonlyArray<StrokePoint>>>,
  pageWidth: number,
  pageHeight: number,
): string {
  if (!finitePositive(pageWidth) || !finitePositive(pageHeight)) return "";
  const parts: string[] = [];
  for (const polygon of polygons) {
    for (const ring of polygon) {
      if (!Array.isArray(ring) || ring.length < 3) return "";
      const points: string[] = [];
      for (const point of ring) {
        if (!isUnitPoint(point)) return "";
        points.push(
          `${round2(point.xPct * pageWidth)} ${round2(point.yPct * pageHeight)}`,
        );
      }
      parts.push(`M ${points.join(" L ")} Z`);
    }
  }
  return parts.join(" ");
}

export function eraseStrokeGeometry({
  stroke,
  eraserPoints,
  pageWidth,
  pageHeight,
  eraserRadiusPx,
  screenToPageScale,
}: {
  stroke: AnnotationStroke | StrokeGeometry;
  eraserPoints: ReadonlyArray<StrokePoint>;
  pageWidth: number;
  pageHeight: number;
  eraserRadiusPx: number;
  screenToPageScale: number;
}): EraseStrokeResult {
  const sourceGeometry = visibleGeometry(stroke);
  if (!sourceGeometry || !validStyle(stroke)) {
    return { kind: "rejected", reason: "invalid-stroke" };
  }
  if (
    !finitePositive(pageWidth) ||
    !finitePositive(pageHeight) ||
    !finitePositive(eraserRadiusPx) ||
    !finitePositive(screenToPageScale) ||
    !Array.isArray(eraserPoints) ||
    eraserPoints.length === 0
  ) {
    return { kind: "rejected", reason: "invalid-stroke" };
  }
  if (eraserPoints.length > MAX_ERASER_SAMPLES) {
    return { kind: "rejected", reason: "budget-exceeded" };
  }
  if (!eraserPoints.every(isUnitPoint)) {
    return { kind: "rejected", reason: "invalid-stroke" };
  }

  const radius = eraserRadiusPx * screenToPageScale;
  const centers = expandSweep(
    eraserPoints.map((point) => toPixel(point, pageWidth, pageHeight)),
    Math.max(radius * 0.5, 0.5),
  );
  if (!centers) return { kind: "rejected", reason: "budget-exceeded" };

  const estimate = estimateSourceWork(sourceGeometry);
  const clippingVertices = centers.length * (CIRCLE_VERTICES + 1);
  if (
    estimate.vertices * Math.max(1, estimate.booleanOperations) +
      estimate.vertices * clippingVertices +
      clippingVertices * centers.length >
    MAX_GEOMETRY_WORK
  ) {
    return { kind: "rejected", reason: "budget-exceeded" };
  }

  let source: ReturnType<typeof sourcePolygons>;
  try {
    source = sourcePolygons(
      sourceGeometry,
      stroke.widthPx,
      pageWidth,
      pageHeight,
      stroke.penWidths,
    );
  } catch {
    return { kind: "rejected", reason: "clipping-failed" };
  }
  if ("kind" in source) return source;

  let visibleSource: MultiPolygon;
  try {
    visibleSource = normalizeMultiPolygon(
      intersection(source.polygons, pageBoundsPolygon(pageWidth, pageHeight)),
    );
  } catch {
    return { kind: "rejected", reason: "clipping-failed" };
  }
  if (visibleSource.length === 0) {
    return { kind: "rejected", reason: "invalid-stroke" };
  }

  let eraser: MultiPolygon;
  try {
    eraser = unionCircles(centers, radius);
  } catch {
    return { kind: "rejected", reason: "clipping-failed" };
  }

  let output: MultiPolygon;
  try {
    output = normalizeMultiPolygon(diff(visibleSource, eraser));
  } catch {
    return { kind: "rejected", reason: "clipping-failed" };
  }
  if (output.length === 0) return { kind: "deleted" };

  const sourceArea = multiPolygonArea(visibleSource);
  const outputArea = multiPolygonArea(output);
  if (sourceArea - outputArea <= MIN_AREA_PX2) return { kind: "unchanged" };

  const normalized = normalizeOutput(output, pageWidth, pageHeight);
  if ("kind" in normalized) return normalized;
  const mirror = normalized.polygons[0]?.[0];
  if (!mirror) return { kind: "rejected", reason: "invalid-stroke" };
  return {
    kind: "updated",
    geometry: {
      points: mirror.map((point) => ({ ...point })),
      geometry: { type: "outline", polygons: normalized.polygons },
      color: stroke.color,
      opacity: stroke.opacity,
      widthPx: stroke.widthPx,
    },
  };
}

function pageBoundsPolygon(pageWidth: number, pageHeight: number): Polygon {
  return [
    [
      [0, 0],
      [pageWidth, 0],
      [pageWidth, pageHeight],
      [0, pageHeight],
      [0, 0],
    ],
  ];
}

function estimateSourceWork(geometry: CanonicalStrokeGeometry): {
  vertices: number;
  booleanOperations: number;
} {
  if (geometry.type === "outline") {
    return {
      vertices: geometry.polygons.reduce(
        (total, polygon) =>
          total + polygon.reduce((sum, ring) => sum + ring.length + 1, 0),
        0,
      ),
      booleanOperations: 0,
    };
  }
  let points = 0;
  let edges = 0;
  for (const segment of geometry.segments) {
    points += segment.length;
    edges += Math.max(0, segment.length - 1);
  }
  return {
    // Each edge becomes a closed rectangle; each point becomes a closed
    // circle used for round SVG-compatible joins and caps.
    vertices: edges * 5 + points * (CIRCLE_VERTICES + 1),
    booleanOperations: edges + points,
  };
}

export function canonicalGeometry(
  stroke: CanonicalAnnotationStroke | StrokeGeometry,
): CanonicalStrokeGeometry | null {
  if (
    !Array.isArray(stroke.points) ||
    stroke.points.length === 0 ||
    stroke.points.length > MAX_STROKE_POINTS ||
    !stroke.points.every(isUnitPoint)
  ) {
    return null;
  }
  if ("geometry" in stroke && stroke.geometry) {
    const geometry = validateCanonicalGeometry(stroke.geometry);
    const mirror =
      geometry?.type === "centerline"
        ? geometry.segments[0]
        : geometry?.polygons[0]?.[0];
    return mirror && samePoints(stroke.points, mirror) ? geometry : null;
  }
  return validateCanonicalGeometry({
    type: "centerline",
    segments: [stroke.points],
  });
}

function validateCanonicalGeometry(
  geometry: CanonicalStrokeGeometry,
): CanonicalStrokeGeometry | null {
  if (!geometry || typeof geometry !== "object") return null;
  if (geometry.type === "centerline") {
    if (
      !Array.isArray(geometry.segments) ||
      geometry.segments.length === 0 ||
      geometry.segments.length > MAX_STROKE_SEGMENTS
    ) {
      return null;
    }
    let points = 0;
    for (const segment of geometry.segments) {
      if (!Array.isArray(segment) || segment.length === 0) return null;
      points += segment.length;
      if (points > MAX_STROKE_POINTS || !segment.every(isUnitPoint))
        return null;
    }
    return geometry;
  }
  if (geometry.type !== "outline") return null;
  if (
    !Array.isArray(geometry.polygons) ||
    geometry.polygons.length === 0 ||
    geometry.polygons.length > MAX_STROKE_POLYGONS
  ) {
    return null;
  }
  let rings = 0;
  let vertices = 0;
  for (const polygon of geometry.polygons) {
    if (
      !Array.isArray(polygon) ||
      polygon.length === 0 ||
      polygon.length > MAX_RINGS_PER_POLYGON
    ) {
      return null;
    }
    rings += polygon.length;
    if (rings > MAX_STROKE_RINGS) return null;
    for (const ring of polygon) {
      if (
        !Array.isArray(ring) ||
        ring.length < 3 ||
        ring.length > MAX_RING_VERTICES ||
        !ring.every(isUnitPoint) ||
        distinctPointCount(ring) < 3
      ) {
        return null;
      }
      vertices += ring.length;
      if (vertices > MAX_STROKE_POINTS) return null;
    }
  }
  return geometry;
}

function sourcePolygons(
  geometry: CanonicalStrokeGeometry,
  widthPx: number,
  pageWidth: number,
  pageHeight: number,
  penWidths?: readonly number[],
):
  | { polygons: MultiPolygon }
  | { kind: "rejected"; reason: "invalid-stroke" | "budget-exceeded" } {
  if (geometry.type === "outline") {
    // Outline coordinates already describe filled ink in page space, and a
    // centerline's width is in page px too, so both scale with the page.
    const polygons: MultiPolygon = geometry.polygons.map((polygon) =>
      polygon.map((ring) =>
        closeRing(
          ring.map((point) => {
            const pixel = toPixel(point, pageWidth, pageHeight);
            return [pixel.x, pixel.y] as Position;
          }),
        ),
      ),
    );
    return { polygons };
  }
  const polygons: MultiPolygon = [];
  for (const [segmentIndex, segment] of geometry.segments.entries()) {
    const pxPoints = segment.map((point) => toPixel(point, pageWidth, pageHeight));
    const useVariable =
      segmentIndex === 0 &&
      Array.isArray(penWidths) &&
      penWidths.length === pxPoints.length;
    const ribbons = useVariable
      ? normalizeMultiPolygon(
          variableWidthPolygon(
            pxPoints,
            penWidths.map((f) => Math.max(0.25, (widthPx * f) / 2)),
          ),
        )
      : strokeToRoundRibbon(pxPoints, widthPx);
    if (ribbons.length === 0) {
      return { kind: "rejected", reason: "invalid-stroke" };
    }
    polygons.push(...ribbons);
  }
  if (countVertices(polygons) > MAX_STROKE_POINTS * 2) {
    return { kind: "rejected", reason: "budget-exceeded" };
  }
  return { polygons };
}

function strokeToRoundRibbon(
  source: ReadonlyArray<PixelPoint>,
  width: number,
): MultiPolygon {
  const points = dedupeConsecutive(source);
  if (!finitePositive(width) || points.length === 0) return [];
  const radius = width / 2;
  let combined: MartinezGeometry | null = null;
  const add = (polygon: Polygon) => {
    combined = combined ? union(combined, polygon) : polygon;
    if (!combined) throw new Error("empty ribbon union");
  };
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]!;
    const end = points[index + 1]!;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length <= EPSILON) continue;
    const offsetX = (-dy / length) * radius;
    const offsetY = (dx / length) * radius;
    add([
      closeRing([
        [start.x + offsetX, start.y + offsetY],
        [end.x + offsetX, end.y + offsetY],
        [end.x - offsetX, end.y - offsetY],
        [start.x - offsetX, start.y - offsetY],
      ]),
    ]);
  }
  for (const point of points) add([circleRing(point, radius)]);
  return normalizeMultiPolygon(combined);
}

export function strokeToRibbonPolygon(
  polyline: ReadonlyArray<PixelPoint>,
  width: number,
): Polygon | null {
  const points = dedupeConsecutive(polyline);
  if (!finitePositive(width) || points.length === 0) return null;
  if (points.length === 1) return [circleRing(points[0]!, width / 2)];

  const half = width / 2;
  const perpendiculars: Array<PixelPoint | null> = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const one = points[index]!;
    const two = points[index + 1]!;
    const dx = two.x - one.x;
    const dy = two.y - one.y;
    const length = Math.hypot(dx, dy);
    perpendiculars.push(
      length <= EPSILON ? null : { x: -dy / length, y: dx / length },
    );
  }
  if (!perpendiculars.some(Boolean)) return [circleRing(points[0]!, half)];

  const left: PixelPoint[] = [];
  const right: PixelPoint[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index]!;
    const previous = index > 0 ? perpendiculars[index - 1] : null;
    const next = index < perpendiculars.length ? perpendiculars[index] : null;
    const offset = miterOffset(previous, next, half);
    left.push({ x: point.x + offset.x, y: point.y + offset.y });
    right.push({ x: point.x - offset.x, y: point.y - offset.y });
  }
  const ring: Ring = [
    ...left.map((point) => [point.x, point.y] as Position),
    ...right.reverse().map((point) => [point.x, point.y] as Position),
  ];
  return [closeRing(ring)];
}

function miterOffset(
  previous: PixelPoint | null | undefined,
  next: PixelPoint | null | undefined,
  half: number,
): PixelPoint {
  if (!previous && !next) return { x: 0, y: 0 };
  if (!previous) return { x: next!.x * half, y: next!.y * half };
  if (!next) return { x: previous.x * half, y: previous.y * half };
  let x = previous.x + next.x;
  let y = previous.y + next.y;
  const length = Math.hypot(x, y);
  if (length <= EPSILON) return { x: previous.x * half, y: previous.y * half };
  x /= length;
  y /= length;
  const cosine = previous.x * x + previous.y * y;
  const multiplier = Math.max(
    -4,
    Math.min(4, Math.abs(cosine) <= EPSILON ? 1 : 1 / cosine),
  );
  return { x: x * half * multiplier, y: y * half * multiplier };
}

function unionCircles(centers: PixelPoint[], radius: number): MultiPolygon {
  let combined: MartinezGeometry | null = null;
  for (const center of centers) {
    const polygon: Polygon = [circleRing(center, radius)];
    combined = combined ? union(combined, polygon) : polygon;
    if (!combined) throw new Error("empty circle union");
  }
  return normalizeMultiPolygon(combined);
}

function normalizeMultiPolygon(
  geometry: MartinezGeometry | null,
): MultiPolygon {
  if (!geometry || geometry.length === 0) return [];
  const first = geometry[0];
  if (!first) return [];
  const firstNested = first[0];
  if (!firstNested) return [];
  return typeof firstNested[0] === "number"
    ? [geometry as Polygon]
    : (geometry as MultiPolygon);
}

function normalizeOutput(
  polygons: MultiPolygon,
  pageWidth: number,
  pageHeight: number,
):
  | { polygons: StrokePoint[][][] }
  | { kind: "rejected"; reason: "invalid-stroke" | "budget-exceeded" } {
  if (polygons.length > MAX_STROKE_POLYGONS) {
    return { kind: "rejected", reason: "budget-exceeded" };
  }
  const result: StrokePoint[][][] = [];
  let ringCount = 0;
  let vertexCount = 0;
  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || polygon.length === 0) {
      return { kind: "rejected", reason: "invalid-stroke" };
    }
    if (polygon.length > MAX_RINGS_PER_POLYGON) {
      return { kind: "rejected", reason: "budget-exceeded" };
    }
    ringCount += polygon.length;
    if (ringCount > MAX_STROKE_RINGS) {
      return { kind: "rejected", reason: "budget-exceeded" };
    }
    const nextPolygon: StrokePoint[][] = [];
    for (const rawRing of polygon) {
      const opened = openRing(rawRing);
      if (opened.length < 3 || Math.abs(ringArea(rawRing)) <= MIN_AREA_PX2) {
        return { kind: "rejected", reason: "invalid-stroke" };
      }
      const ring = simplifyClosedRing(opened, 0.15);
      if (ring.length > MAX_RING_VERTICES) {
        return { kind: "rejected", reason: "budget-exceeded" };
      }
      vertexCount += ring.length;
      if (vertexCount > MAX_STROKE_POINTS) {
        return { kind: "rejected", reason: "budget-exceeded" };
      }
      const normalized = ring.map(([x, y]) => ({
        xPct: round6(x / pageWidth),
        yPct: round6(y / pageHeight),
      }));
      if (
        !normalized.every(isUnitPoint) ||
        distinctPointCount(normalized) < 3
      ) {
        return { kind: "rejected", reason: "invalid-stroke" };
      }
      nextPolygon.push(normalized);
    }
    result.push(nextPolygon);
  }
  return { polygons: result };
}

/**
 * Drops intermediate vertices along a closed ring that lie within `tolerancePx`
 * of the straight segment between their neighbors. Keeps partial-erase outline
 * payloads compact without visibly altering stroke edges.
 */
function simplifyClosedRing(ring: Ring, tolerancePx: number): Ring {
  if (ring.length <= 4) return ring;
  let current = ring;
  // Two passes catch consecutive collinear splits left by polygon boolean ops.
  for (let pass = 0; pass < 2; pass += 1) {
    const next: Ring = [];
    const count = current.length;
    for (let index = 0; index < count; index += 1) {
      const prev = next.length > 0 ? next[next.length - 1]! : current[count - 1]!;
      const point = current[index]!;
      const after = current[(index + 1) % count]!;
      if (pointToSegmentDistance(point, prev, after) <= tolerancePx) {
        continue;
      }
      next.push(point);
    }
    if (next.length < 3 || next.length === current.length) break;
    current = next;
  }
  return current.length >= 3 ? current : ring;
}

function pointToSegmentDistance(
  point: Position,
  start: Position,
  end: Position,
): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= EPSILON) {
    return Math.hypot(point[0] - start[0], point[1] - start[1]);
  }
  const t = Math.max(
    0,
    Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lenSq),
  );
  const projX = start[0] + t * dx;
  const projY = start[1] + t * dy;
  return Math.hypot(point[0] - projX, point[1] - projY);
}

function expandSweep(
  points: PixelPoint[],
  spacing: number,
): PixelPoint[] | null {
  const expanded: PixelPoint[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index]!;
    const previous = points[index - 1];
    if (previous) {
      const steps = Math.ceil(
        Math.hypot(point.x - previous.x, point.y - previous.y) / spacing,
      );
      for (let step = 1; step < steps; step += 1) {
        expanded.push({
          x: previous.x + ((point.x - previous.x) * step) / steps,
          y: previous.y + ((point.y - previous.y) * step) / steps,
        });
        if (expanded.length >= MAX_ERASER_CIRCLES) return null;
      }
    }
    expanded.push(point);
    if (expanded.length > MAX_ERASER_CIRCLES) return null;
  }
  return expanded;
}

function circleRing(center: PixelPoint, radius: number): Ring {
  const ring: Ring = [];
  for (let index = 0; index < CIRCLE_VERTICES; index += 1) {
    const angle = (index / CIRCLE_VERTICES) * Math.PI * 2;
    ring.push([
      center.x + Math.cos(angle) * radius,
      center.y + Math.sin(angle) * radius,
    ]);
  }
  return closeRing(ring);
}

function closeRing(ring: Ring): Ring {
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    ring.push([first[0], first[1]]);
  }
  return ring;
}

function openRing(ring: Ring): Ring {
  if (ring.length < 2) return ring.slice();
  const first = ring[0]!;
  const last = ring[ring.length - 1]!;
  return first[0] === last[0] && first[1] === last[1]
    ? ring.slice(0, -1)
    : ring.slice();
}

function multiPolygonArea(polygons: MultiPolygon): number {
  return polygons.reduce(
    (sum, polygon) =>
      sum +
      polygon.reduce(
        (area, ring, index) =>
          area + (index === 0 ? 1 : -1) * Math.abs(ringArea(ring)),
        0,
      ),
    0,
  );
}

function ringArea(ring: Ring): number {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const one = ring[index]!;
    const two = ring[(index + 1) % ring.length]!;
    area += one[0] * two[1] - two[0] * one[1];
  }
  return area / 2;
}

function countVertices(polygons: MultiPolygon): number {
  return polygons.reduce(
    (total, polygon) =>
      total + polygon.reduce((sum, ring) => sum + ring.length, 0),
    0,
  );
}

function samePoints(
  left: ReadonlyArray<StrokePoint>,
  right: ReadonlyArray<StrokePoint>,
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (point, index) =>
        point.xPct === right[index]?.xPct && point.yPct === right[index]?.yPct,
    )
  );
}

function distinctPointCount(points: ReadonlyArray<StrokePoint>): number {
  return new Set(points.map((point) => `${point.xPct}:${point.yPct}`)).size;
}

function dedupeConsecutive(points: ReadonlyArray<PixelPoint>): PixelPoint[] {
  const output: PixelPoint[] = [];
  for (const point of points) {
    const previous = output[output.length - 1];
    if (
      previous &&
      Math.hypot(point.x - previous.x, point.y - previous.y) <= EPSILON
    )
      continue;
    output.push(point);
  }
  return output;
}

function toPixel(
  point: StrokePoint,
  pageWidth: number,
  pageHeight: number,
): PixelPoint {
  return { x: point.xPct * pageWidth, y: point.yPct * pageHeight };
}

function isUnitPoint(point: StrokePoint): boolean {
  return Boolean(
    point &&
    Number.isFinite(point.xPct) &&
    Number.isFinite(point.yPct) &&
    point.xPct >= 0 &&
    point.xPct <= 1 &&
    point.yPct >= 0 &&
    point.yPct <= 1,
  );
}

function validStyle(stroke: AnnotationStroke | StrokeGeometry): boolean {
  return (
    typeof stroke.color === "string" &&
    /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(
      stroke.color,
    ) &&
    Number.isFinite(stroke.opacity) &&
    stroke.opacity >= 0 &&
    stroke.opacity <= 1 &&
    finitePositive(stroke.widthPx) &&
    stroke.widthPx <= 200
  );
}

function finitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
