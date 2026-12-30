import { boxTurnOf } from "@/lib/text-markup";
import { counterBoxStroke, counterFromBox } from "@/lib/counter-marks";
import { turnPoint } from "./rotation";
import { calloutKneeAfter, calloutTip, withCalloutLeader } from "../stroke-layer/callout-leader";
import {
  canonicalGeometry,
  visibleGeometry,
  type CanonicalAnnotationStroke,
  type CanonicalStrokeGeometry,
} from "../stroke-layer/geometry-eraser";
import { withFittedTextBoxHeight } from "../stroke-layer/text-box-layout";
import { isSideways, mirroredMemberAngle } from "@/vendor/survey-viewer/src/utils/groupResize.js";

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
      frameAngle?: number;
    }
  | { kind: "rotate"; angleDeg: number; cx: number; cy: number };

type PixelPoint = { x: number; y: number };

export function selectionBBox(
  stroke: CanonicalAnnotationStroke,
  pageWidth: number,
  pageHeight: number,
  screenToPageScale = 1,
  options: { halfWidth?: boolean } = {},
): SelectionBBox | null {
  stroke = withFittedTextBoxHeight(stroke, pageWidth, pageHeight);
  // A callout's handles frame its box; its arrow has a handle of its own.
  if (calloutTip(stroke) && stroke.geometry?.type === "centerline") {
    const ring = stroke.geometry.segments[0]!;
    stroke = { ...stroke, points: ring, geometry: { type: "centerline", segments: [ring] } };
  }
  const points = pixelPoints(stroke, pageWidth, pageHeight);
  if (!points) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const angle = boxTurnOf(stroke);
  for (const world of points) {
    const point = angle ? turnPoint(world,{x:0,y:0},-angle) : world;
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  if (!finitePositive(screenToPageScale)) return null;
  const padding =
    options.halfWidth === false || canonicalGeometry(stroke)?.type === "outline"
      ? 0
      : stroke.widthPx / 2;
  const center = turnPoint({x:(left+right)/2,y:(top+bottom)/2},{x:0,y:0},angle);
  return {
    left: center.x - (right-left)/2 - padding,
    top: center.y - (bottom-top)/2 - padding,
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
  if (stroke.counter && transform.kind !== "move") {
    // A pin turns its tail and stays round, so its own box is what is changed.
    const page = { width: pageWidth, height: pageHeight };
    const box = transformStroke(counterBoxStroke(stroke, page), transform, pageWidth, pageHeight);
    return box && counterFromBox(stroke, box, page);
  }
  const points = pixelPoints(stroke, pageWidth, pageHeight);
  if (!points || !validTransform(transform)) return null;
  const geometry = canonicalGeometry(stroke);
  if (!geometry) return null;
  // A callout's box moves and resizes; its arrow keeps pointing at its spot.
  const tip = calloutTip({ ...stroke, geometry });
  if (tip && geometry.type === "centerline") {
    const box = transformGeometry(
      uprightThroughFlip(
        { type: "centerline", segments: [geometry.segments[0]!] },
        transform,
        0,
        pageWidth,
        pageHeight,
      ),
      transform,
      pageWidth,
      pageHeight,
    );
    if (!box || box.type !== "centerline") return null;
    return withCalloutLeader(
      { ...stroke, points: box.segments[0]!, geometry: box },
      tip,
      pageWidth,
      pageHeight,
      calloutKneeAfter({ ...stroke, geometry }, box.segments[0]!, tip, pageWidth, pageHeight),
    );
  }
  const nextGeometry = transformGeometry(
    stroke.image || stroke.text
      ? uprightThroughFlip(geometry, transform, stroke.rotationDeg ?? 0, pageWidth, pageHeight)
      : geometry,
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
  const flippedTurn =
    transform.kind === "resize" && stroke.rotationDeg !== undefined && flips(transform)
      ? mirroredMemberAngle(stroke.rotationDeg, transform.scaleX, transform.scaleY, transform.frameAngle ?? 0)
      : stroke.rotationDeg;
  const rotationDeg = transform.kind === "rotate" ? (((stroke.rotationDeg ?? 0) + transform.angleDeg) % 360 + 360) % 360 : flippedTurn;
  let shape = stroke.shape;
  if (shape?.midpoint) {
    const moved = applyTransform({x: shape.midpoint.xPct * pageWidth, y: shape.midpoint.yPct * pageHeight}, transform);
    const midpoint = {xPct: round6(moved.x / pageWidth), yPct: round6(moved.y / pageHeight)};
    if (!isUnitPoint(midpoint)) return null;
    shape = { ...shape, midpoint };
  }
  return { ...stroke, ...(shape ? {shape} : {}), ...(rotationDeg === undefined ? {} : {rotationDeg}), points: mirror, geometry: nextGeometry };
}

function flips(transform: StrokeTransform): boolean {
  return transform.kind === "resize" && (transform.scaleX < 0 || transform.scaleY < 0);
}

/**
 * Words and pictures pass through a flip the right way round, as in Survey
 * (resizeMinimum.js): their box is mirrored in its own turn first, so the
 * resize's mirror puts its corners back in order on the other side.
 */
function uprightThroughFlip(
  geometry: CanonicalStrokeGeometry,
  transform: StrokeTransform,
  turn: number,
  pageWidth: number,
  pageHeight: number,
): CanonicalStrokeGeometry {
  if (transform.kind !== "resize" || !flips(transform) || geometry.type !== "centerline") return geometry;
  const ring = geometry.segments[0];
  if (!ring?.length) return geometry;
  const sideways = isSideways(turn - (transform.frameAngle ?? 0));
  const mirrorX = (sideways ? transform.scaleY : transform.scaleX) < 0;
  const mirrorY = (sideways ? transform.scaleX : transform.scaleY) < 0;
  const own = ring.map((point) =>
    turnPoint({ x: point.xPct * pageWidth, y: point.yPct * pageHeight }, { x: 0, y: 0 }, -turn));
  const xs = own.map((point) => point.x);
  const ys = own.map((point) => point.y);
  const sumX = Math.min(...xs) + Math.max(...xs);
  const sumY = Math.min(...ys) + Math.max(...ys);
  const mirrored = own.map((point) => {
    const back = turnPoint(
      { x: mirrorX ? sumX - point.x : point.x, y: mirrorY ? sumY - point.y : point.y },
      { x: 0, y: 0 },
      turn,
    );
    return { xPct: back.x / pageWidth, yPct: back.y / pageHeight };
  });
  return { type: "centerline", segments: [mirrored, ...geometry.segments.slice(1)] };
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
    const anchor = {x:transform.anchorX,y:transform.anchorY};
    const angle = transform.frameAngle ?? 0;
    const local = turnPoint(point,anchor,-angle);
    return turnPoint({x:anchor.x + (local.x-anchor.x)*transform.scaleX, y:anchor.y+(local.y-anchor.y)*transform.scaleY}, anchor,angle);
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
  const geometry = visibleGeometry(stroke);
  if (!geometry) return null;
  const source =
    geometry.type === "centerline"
      ? geometry.segments.flat()
      : geometry.polygons.flat(2);
  if (source.length === 0 || source.length > MAX_TRANSFORM_POINTS) return null;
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
