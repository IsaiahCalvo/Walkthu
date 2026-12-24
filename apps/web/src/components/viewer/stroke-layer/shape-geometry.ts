import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  CLOUD_SHAPE_KINDS,
  FILL_SHAPE_KINDS,
  normalizeAnnotationStroke,
  type ArrowheadStyle,
} from "@/lib/annotation-mutation";
import { canHoldHatch, isHatchPattern, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { isPenType, type PenType } from "@/lib/markup-geometry/pen-types";
import { penWidthFactors, roundPenFactors } from "@/lib/markup-geometry/pen-width";
import type { StrokePoint } from "./stroke-path";
import {
  SPLINE_MAX_CORNERS,
  SPLINE_STEP,
  sampleSplinePercent,
  splineCorners,
  splineStep,
} from "./poly-spline";

/**
 * Whether a picked mark takes the Endings setting, as Survey's: any open line,
 * but not a Length, which draws its own arrows.
 */
export function takesEndings(shapeKind: string | undefined, measureKind?: string): boolean {
  return (shapeKind === "line" || shapeKind === "arrow" || shapeKind === "polyline") && measureKind !== "length";
}

/** A new fill lets the plan show through. */
export const DEFAULT_FILL_OPACITY = 0.3;

export const SHAPE_TOOL_IDS = [
  "shape-rect",
  "shape-ellipse",
  "shape-line",
  "shape-arrow",
  // As in Survey: a rectangle drawn with the cloud line.
  "shape-cloud",
] as const;

export type ShapeToolId = (typeof SHAPE_TOOL_IDS)[number];
export type ShapeKind = "rect" | "ellipse" | "line" | "arrow";

const ELLIPSE_SEGMENTS = 32;
const ARROW_HALF_ANGLE = (28 * Math.PI) / 180;
const ARROW_HEAD_SHAFT_FRACTION = 0.25;
const ARROW_HEAD_PAGE_FRACTION = 0.04;

export function isShapeTool(tool: string): tool is ShapeToolId {
  return (SHAPE_TOOL_IDS as readonly string[]).includes(tool);
}

export function shapeKindForTool(tool: ShapeToolId): ShapeKind {
  return tool === "shape-cloud" ? "rect" : (tool.slice("shape-".length) as ShapeKind);
}

export type ShapeLineStyle = "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";

/** Cloud only fits shapes that enclose or trace a region. */
export function shapeLineStyle(
  kind: string,
  lineStyle: ShapeLineStyle,
): ShapeLineStyle {
  return lineStyle === "cloud" && !(CLOUD_SHAPE_KINDS as readonly string[]).includes(kind)
    ? "solid"
    : lineStyle;
}

export function arrowheadFields(
  start: ArrowheadStyle | undefined,
  end: ArrowheadStyle | undefined,
): { startArrowheadStyle?: ArrowheadStyle; arrowheadStyle?: ArrowheadStyle } {
  return {
    ...(start && start !== "none" ? { startArrowheadStyle: start } : {}),
    ...(end && end !== "none" ? { arrowheadStyle: end } : {}),
  };
}

/** A cloud's bump size; the default (2) is left out of the saved shape. */
export function cloudFields(
  lineStyle: string | undefined,
  intensity: number | undefined,
): { cloudIntensity?: number } {
  if (lineStyle !== "cloud" || intensity === undefined) return {};
  if (!Number.isFinite(intensity) || intensity < 1 || intensity > 20) return {};
  return intensity === DEFAULT_CLOUD_INTENSITY ? {} : { cloudIntensity: intensity };
}

/** Fill fields for a closed shape; nothing for "none" or an open one. */
export function fillFields(
  kind: string,
  fillColor: string | undefined,
  fillOpacity: number | undefined,
): { fillColor?: string; fillOpacity?: number } {
  if (!fillColor || fillColor === "none") return {};
  if (!(FILL_SHAPE_KINDS as readonly string[]).includes(kind)) return {};
  return { fillColor, fillOpacity: fillOpacity ?? DEFAULT_FILL_OPACITY };
}

/** A hatch for a shape that can hold one; nothing otherwise. */
export function hatchFields(kind: string, hatch: string | undefined): { hatch?: HatchPattern } {
  return canHoldHatch(kind) && isHatchPattern(hatch) ? { hatch } : {};
}

export function shapeDraftStroke({
  tool,
  start,
  end,
  constrain,
  lineInside = false,
  pageWidth,
  pageHeight,
  color,
  widthPx,
  lineStyle = "solid",
  startArrowhead,
  endArrowhead,
  fillColor,
  fillOpacity,
  cloudIntensity,
  hatch,
}: {
  tool: ShapeToolId;
  start: StrokePoint;
  end: StrokePoint;
  constrain: boolean;
  /**
   * Keep a box's or an oval's line inside the drag, its outer edge on the path
   * the pointer took, as Survey's. A cloud keeps its corners on the drag.
   */
  lineInside?: boolean;
  pageWidth: number;
  pageHeight: number;
  color: string;
  widthPx: number;
  lineStyle?: ShapeLineStyle;
  /** Endings for a line; ignored by other shapes. */
  startArrowhead?: ArrowheadStyle;
  endArrowhead?: ArrowheadStyle;
  fillColor?: string;
  fillOpacity?: number;
  /** Bump size when the line style is cloud. */
  cloudIntensity?: number;
  /** Line pattern inside a rect or ellipse. */
  hatch?: HatchPattern;
}): AnnotationStroke | null {
  if (!validPage(pageWidth, pageHeight) || !validPoint(start) || !validPoint(end)) {
    return null;
  }
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) {
    return null;
  }
  if (!Number.isFinite(widthPx) || widthPx <= 0 || widthPx > 200) return null;

  const kind = shapeKindForTool(tool);
  const startPx = toPixels(start, pageWidth, pageHeight);
  const rawEndPx = toPixels(end, pageWidth, pageHeight);
  const endPx = constrainedEnd(
    kind,
    startPx,
    rawEndPx,
    constrain,
    pageWidth,
    pageHeight,
  );
  const inset = lineInside && (kind === "rect" || kind === "ellipse") && shapeLineStyle(kind, lineStyle) !== "cloud"
    ? widthPx / 2
    : 0;
  const segmentsPx = shapeSegments(
    kind,
    movedToward(startPx, endPx, inset),
    movedToward(endPx, startPx, inset),
    pageWidth,
    pageHeight,
  );
  if (
    !segmentsPx ||
    segmentsPx.some((segment) =>
      segment.some((point) => !pointWithinPage(point, pageWidth, pageHeight)),
    )
  ) {
    return null;
  }
  const segments = segmentsPx.map((segment) =>
    segment.map((point) => toPercent(point, pageWidth, pageHeight)),
  );
  if (!validShapeTopology(kind, segments)) return null;
  const stroke = {
    points: segments[0]!,
    geometry: { type: "centerline", segments },
    color,
    opacity: 1,
    widthPx,
    lineStyle: shapeLineStyle(kind, lineStyle),
    shape: {
      kind,
      ...(kind === "line" ? arrowheadFields(startArrowhead, endArrowhead) : {}),
      ...fillFields(kind, fillColor, fillOpacity),
      ...hatchFields(kind, hatch),
      ...cloudFields(shapeLineStyle(kind, lineStyle), cloudIntensity),
    },
  } satisfies AnnotationStroke;
  const normalized = normalizeAnnotationStroke(stroke);
  return normalized.ok ? normalized.value : null;
}

function validShapeTopology(
  kind: ShapeKind,
  segments: StrokePoint[][],
): boolean {
  const distinct = (points: StrokePoint[]) =>
    new Set(points.map((point) => `${point.xPct}:${point.yPct}`)).size;
  const same = (left: StrokePoint | undefined, right: StrokePoint | undefined) =>
    Boolean(
      left &&
        right &&
        left.xPct === right.xPct &&
        left.yPct === right.yPct,
    );
  if (kind === "line") {
    return segments.length === 1 && segments[0]?.length === 2 && distinct(segments[0]) === 2;
  }
  if (kind === "arrow") {
    const shaft = segments[0];
    const head = segments[1];
    return Boolean(
      segments.length === 2 &&
        shaft?.length === 2 &&
        head?.length === 3 &&
        distinct(shaft) === 2 &&
        distinct(head) === 3 &&
        same(shaft[1], head[1]),
    );
  }
  const segment = segments[0];
  if (kind === "rect") {
    return Boolean(
      segments.length === 1 &&
        segment?.length === 5 &&
        same(segment[0], segment[4]) &&
        distinct(segment) === 4,
    );
  }
  const hasWidth = new Set(segment?.map((point) => point.xPct)).size > 1;
  const hasHeight = new Set(segment?.map((point) => point.yPct)).size > 1;
  return Boolean(
    segments.length === 1 &&
      segment &&
      segment.length >= 4 &&
      same(segment[0], segment[segment.length - 1]) &&
      distinct(segment) >= 3 &&
      hasWidth &&
      hasHeight,
  );
}

export function shapeDragDistancePx({
  start,
  end,
  pageWidth,
  pageHeight,
}: {
  start: StrokePoint;
  end: StrokePoint;
  pageWidth: number;
  pageHeight: number;
}): number {
  if (!validPage(pageWidth, pageHeight) || !validPoint(start) || !validPoint(end)) {
    return 0;
  }
  return Math.hypot(
    (end.xPct - start.xPct) * pageWidth,
    (end.yPct - start.yPct) * pageHeight,
  );
}

type PixelPoint = { x: number; y: number };

function shapeSegments(
  kind: ShapeKind,
  start: PixelPoint,
  end: PixelPoint,
  pageWidth: number,
  pageHeight: number,
): PixelPoint[][] | null {
  if (kind === "line") return [[start, end]];
  if (kind === "arrow") {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) return [[start, end]];
    const desiredHeadLength = Math.min(
      length * ARROW_HEAD_SHAFT_FRACTION,
      Math.min(pageWidth, pageHeight) * ARROW_HEAD_PAGE_FRACTION,
    );
    const angle = Math.atan2(dy, dx);
    const leftDirection = {
      x: -Math.cos(angle - ARROW_HALF_ANGLE),
      y: -Math.sin(angle - ARROW_HALF_ANGLE),
    };
    const rightDirection = {
      x: -Math.cos(angle + ARROW_HALF_ANGLE),
      y: -Math.sin(angle + ARROW_HALF_ANGLE),
    };
    const headLength = desiredHeadLength;
    const left = {
      x: end.x + headLength * leftDirection.x,
      y: end.y + headLength * leftDirection.y,
    };
    const right = {
      x: end.x + headLength * rightDirection.x,
      y: end.y + headLength * rightDirection.y,
    };
    return fitSegmentsWithinPage(
      [[start, end], [left, end, right]],
      pageWidth,
      pageHeight,
    );
  }

  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxY = Math.max(start.y, end.y);
  if (kind === "rect") {
    return [[
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
      { x: minX, y: minY },
    ]];
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const radiusX = (maxX - minX) / 2;
  const radiusY = (maxY - minY) / 2;
  const ellipse: PixelPoint[] = [];
  for (let index = 0; index <= ELLIPSE_SEGMENTS; index += 1) {
    const angle = (index / ELLIPSE_SEGMENTS) * Math.PI * 2;
    ellipse.push({
      x: centerX + radiusX * Math.cos(angle),
      y: centerY + radiusY * Math.sin(angle),
    });
  }
  return [ellipse];
}

/** A corner moved this far toward the other one on each axis, never past the middle. */
function movedToward(from: PixelPoint, to: PixelPoint, by: number): PixelPoint {
  if (by <= 0) return from;
  const step = (a: number, b: number) => a + Math.sign(b - a) * Math.min(by, Math.abs(b - a) * 0.49);
  return { x: step(from.x, to.x), y: step(from.y, to.y) };
}

function constrainedEnd(
  kind: ShapeKind,
  start: PixelPoint,
  end: PixelPoint,
  constrain: boolean,
  pageWidth: number,
  pageHeight: number,
): PixelPoint {
  if (!constrain) return end;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (kind === "rect" || kind === "ellipse") {
    const desiredSide = Math.max(Math.abs(dx), Math.abs(dy));
    const xAvailable = dx < 0 ? start.x : pageWidth - start.x;
    const yAvailable = dy < 0 ? start.y : pageHeight - start.y;
    const side = Math.min(desiredSide, xAvailable, yAvailable);
    return {
      x: start.x + (Math.sign(dx) || 1) * side,
      y: start.y + (Math.sign(dy) || 1) * side,
    };
  }
  const desiredLength = Math.hypot(dx, dy);
  if (desiredLength === 0) return end;
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  const direction = { x: Math.cos(angle), y: Math.sin(angle) };
  const length = Math.min(
    desiredLength,
    maxDistanceWithinPage(start, direction, pageWidth, pageHeight),
  );
  return {
    x: start.x + length * direction.x,
    y: start.y + length * direction.y,
  };
}

function maxDistanceWithinPage(
  point: PixelPoint,
  direction: PixelPoint,
  width: number,
  height: number,
): number {
  const limits: number[] = [];
  if (direction.x > 0) limits.push((width - point.x) / direction.x);
  if (direction.x < 0) limits.push((0 - point.x) / direction.x);
  if (direction.y > 0) limits.push((height - point.y) / direction.y);
  if (direction.y < 0) limits.push((0 - point.y) / direction.y);
  return limits.length > 0 ? Math.max(0, Math.min(...limits)) : 0;
}

function fitSegmentsWithinPage(
  segments: PixelPoint[][],
  width: number,
  height: number,
): PixelPoint[][] | null {
  const points = segments.flat();
  if (points.length === 0) return null;
  const bounds = pixelBounds(points);
  if (!bounds) return null;
  const boundsWidth = bounds.maxX - bounds.minX;
  const boundsHeight = bounds.maxY - bounds.minY;
  const scale = Math.min(
    1,
    boundsWidth > 0 ? width / boundsWidth : 1,
    boundsHeight > 0 ? height / boundsHeight : 1,
  );
  const center = {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
  };
  const scaled = segments.map((segment) =>
    segment.map((point) => ({
      x: center.x + (point.x - center.x) * scale,
      y: center.y + (point.y - center.y) * scale,
    })),
  );
  const scaledBounds = pixelBounds(scaled.flat());
  if (!scaledBounds) return null;
  const dx =
    scaledBounds.minX < 0
      ? -scaledBounds.minX
      : scaledBounds.maxX > width
        ? width - scaledBounds.maxX
        : 0;
  const dy =
    scaledBounds.minY < 0
      ? -scaledBounds.minY
      : scaledBounds.maxY > height
        ? height - scaledBounds.maxY
        : 0;
  return scaled.map((segment) =>
    segment.map((point) => ({ x: point.x + dx, y: point.y + dy })),
  );
}

function pixelBounds(points: PixelPoint[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} | null {
  if (points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    return null;
  }
  return {
    minX: Math.min(...points.map((point) => point.x)),
    minY: Math.min(...points.map((point) => point.y)),
    maxX: Math.max(...points.map((point) => point.x)),
    maxY: Math.max(...points.map((point) => point.y)),
  };
}

function pointWithinPage(point: PixelPoint, width: number, height: number): boolean {
  const epsilon = 1e-7;
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x >= -epsilon &&
    point.x <= width + epsilon &&
    point.y >= -epsilon &&
    point.y <= height + epsilon
  );
}

function validPage(width: number, height: number): boolean {
  return Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0;
}

function validPoint(point: StrokePoint): boolean {
  return (
    Number.isFinite(point.xPct) &&
    point.xPct >= 0 &&
    point.xPct <= 1 &&
    Number.isFinite(point.yPct) &&
    point.yPct >= 0 &&
    point.yPct <= 1
  );
}

function toPixels(point: StrokePoint, width: number, height: number): PixelPoint {
  return { x: point.xPct * width, y: point.yPct * height };
}

function toPercent(point: PixelPoint, width: number, height: number): StrokePoint {
  return {
    xPct: round4(point.x / width),
    yPct: round4(point.y / height),
  };
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * A saved shape with a new line style or endings from the style bar. A
 * choice the shape can't wear (a cloud on a line or a measurement, endings
 * on a closed shape) leaves that part as it was.
 */
export function restyledStroke<T extends AnnotationStroke>(
  stroke: T,
  patch: {
    penType?: PenType;
    overlapMode?: "layered" | "uniform";
    lineStyle?: ShapeLineStyle;
    startArrowhead?: ArrowheadStyle;
    endArrowhead?: ArrowheadStyle;
    /** "none" clears the fill. */
    fillColor?: string;
    fillOpacity?: number;
    /** Bump size; only applies to a cloud. */
    cloudIntensity?: number;
    /** "none" clears the hatch; only rects, ellipses and polygons hold one. */
    hatch?: HatchPattern | "none";
    /** Bend a polyline through its corners, or straighten it again. */
    curved?: boolean;
  },
  /** The page in any unit, for drawing a curve or computing variable pen widths. */
  frame?: { width: number; height: number },
): T {
  const shape = stroke.shape;
  if (stroke.textMarkup?.kind === "highlight" && patch.overlapMode) {
    const { overlapMode: _before, ...markup } = stroke.textMarkup;
    void _before;
    return { ...stroke, textMarkup: patch.overlapMode === "uniform" ? { ...markup, overlapMode: "uniform" } : markup };
  }
  if (!shape) {
    if (
      patch.penType &&
      isPenType(patch.penType) &&
      !stroke.text &&
      !stroke.textMarkup &&
      !stroke.image &&
      stroke.geometry?.type !== "outline"
    ) {
      const centerline =
        stroke.geometry?.type === "centerline" ? stroke.geometry.segments[0] ?? stroke.points : stroke.points;
      if (patch.penType === "basic") {
        const rest = { ...stroke };
        delete rest.penType;
        delete rest.penWidths;
        return rest;
      }
      const w = frame && frame.width > 0 ? frame.width : 1000;
      const h = frame && frame.height > 0 ? frame.height : 1000;
      const pxPoints = centerline.map((pt) => ({ x: pt.xPct * w, y: pt.yPct * h }));
      const factors = penWidthFactors(pxPoints, patch.penType, stroke.widthPx);
      if (factors && factors.length === centerline.length) {
        return {
          ...stroke,
          penType: patch.penType,
          penWidths: roundPenFactors(factors),
        };
      }
    }
    return stroke;
  }
  let next: T = stroke;
  if (patch.lineStyle) {
    const fits =
      patch.lineStyle !== "cloud" ||
      ((CLOUD_SHAPE_KINDS as readonly string[]).includes(shape.kind) && !stroke.measure);
    if (fits) next = { ...next, lineStyle: patch.lineStyle };
  }
  if (
    (patch.startArrowhead !== undefined || patch.endArrowhead !== undefined) &&
    takesEndings(shape.kind, stroke.measure?.kind)
  ) {
    const { arrowheadStyle, startArrowheadStyle, ...rest } = shape;
    next = {
      ...next,
      shape: {
        ...rest,
        ...arrowheadFields(
          patch.startArrowhead ?? startArrowheadStyle,
          patch.endArrowhead ?? arrowheadStyle,
        ),
      },
    };
  }
  if (
    (patch.fillColor !== undefined || patch.fillOpacity !== undefined) &&
    (FILL_SHAPE_KINDS as readonly string[]).includes(shape.kind)
  ) {
    const current = next.shape ?? shape;
    const { fillColor, fillOpacity, ...rest } = current;
    next = {
      ...next,
      shape: {
        ...rest,
        ...fillFields(shape.kind, patch.fillColor ?? fillColor, patch.fillOpacity ?? fillOpacity),
      },
    };
  }
  if (patch.cloudIntensity !== undefined && next.lineStyle === "cloud") {
    const { cloudIntensity: _old, ...rest } = next.shape ?? shape;
    void _old;
    next = { ...next, shape: { ...rest, ...cloudFields("cloud", patch.cloudIntensity) } };
  }
  if (patch.hatch !== undefined && canHoldHatch(shape.kind) && !stroke.measure) {
    const { hatch: _old, ...rest } = next.shape ?? shape;
    void _old;
    next = { ...next, shape: { ...rest, ...(isHatchPattern(patch.hatch) ? { hatch: patch.hatch } : {}) } };
  }
  if (patch.curved !== undefined && shape.kind === "polyline" && (!stroke.measure || stroke.measure.kind === "polylength")) {
    next = curvedPolyline(next, patch.curved, frame) ?? next;
  }
  return next;
}

/**
 * A polyline bent through its corners (the corners are its current points),
 * or a curved one straightened back to its corners. Null when nothing
 * changes or the result would not be valid.
 */
export function curvedPolyline<T extends AnnotationStroke>(
  stroke: T,
  curved: boolean,
  frame?: { width: number; height: number },
): T | null {
  const shape = stroke.shape;
  if (shape?.kind !== "polyline") return null;
  if (stroke.geometry && (stroke.geometry.type !== "centerline" || stroke.geometry.segments.length !== 1)) {
    return null;
  }
  const source = stroke.geometry?.type === "centerline" ? stroke.geometry.segments[0]! : stroke.points;
  const step = splineStep(shape, source.length);
  if (curved === Boolean(step)) return null;
  const { spline: _old, ...rest } = shape;
  void _old;
  let points: StrokePoint[];
  let nextShape: NonNullable<AnnotationStroke["shape"]> = rest;
  if (curved) {
    if (source.length < 3 || source.length > SPLINE_MAX_CORNERS) return null;
    const width = frame && frame.width > 0 ? frame.width : 1;
    const height = frame && frame.height > 0 ? frame.height : 1;
    points = sampleSplinePercent(source, SPLINE_STEP, width, height);
    nextShape = { ...rest, spline: { step: SPLINE_STEP } };
  } else {
    points = splineCorners(source, step);
  }
  const normalized = normalizeAnnotationStroke({
    ...stroke,
    points,
    geometry: { type: "centerline", segments: [points] },
    shape: nextShape,
  });
  return normalized.ok ? (normalized.value as T) : null;
}
