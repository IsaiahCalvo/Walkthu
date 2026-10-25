import {computeDrawnBoundaryShapePreviewGeometry} from "../survey/utils/shapeCommitGeometry";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import type { StrokePoint } from "./stroke-path";

export const SHAPE_TOOL_IDS = [
  "shape-rect",
  "shape-ellipse",
  "shape-polygon",
  "shape-polyline",
  "shape-line",
  "shape-arrow",
] as const;

export type ShapeToolId = (typeof SHAPE_TOOL_IDS)[number];
export type ShapeKind = import("@/lib/annotation-shape").ShapeKind;

const ELLIPSE_SEGMENTS = 32;
const ARROW_HALF_ANGLE = (28 * Math.PI) / 180;
const ARROW_HEAD_SHAFT_FRACTION = 0.25;
const ARROW_HEAD_PAGE_FRACTION = 0.04;

export function isShapeTool(tool: string): tool is ShapeToolId {
  return (SHAPE_TOOL_IDS as readonly string[]).includes(tool);
}

export function shapeKindForTool(tool: ShapeToolId): ShapeKind {
  return tool.slice("shape-".length) as ShapeKind;
}

export function shapeDraftStroke({
  tool,
  start,
  end,
  constrain,
  pageWidth,
  pageHeight,
  color,
  widthPx,
  opacity = 1,
  lineStyle = "solid",
  shapeStyle,
}: {
  tool: ShapeToolId;
  start: StrokePoint;
  end: StrokePoint;
  constrain: boolean;
  pageWidth: number;
  pageHeight: number;
  color: string;
  widthPx: number;
  opacity?: number;
  lineStyle?: "solid" | "dashed" | "dotted" | "cloud";
  shapeStyle?: import("@/lib/annotation-shape").ShapeStyle;
}): AnnotationStroke | null {
  if (!validPage(pageWidth, pageHeight) || !validPoint(start) || !validPoint(end)) {
    return null;
  }
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) {
    return null;
  }
  if (!Number.isFinite(widthPx) || widthPx <= 0 || widthPx > 200) return null;

  const kind = shapeKindForTool(tool);
  if(kind === "polygon" || kind === "polyline")return null;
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
  const modernArrow=kind==="arrow"&&shapeStyle?.arrowheadStyle!==undefined;
  const segmentsPx = shapeSegments(
    modernArrow?"line":kind,
    startPx,
    endPx,
    pageWidth,
    pageHeight,
    lineStyle==="cloud"?0:widthPx,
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
  if (!validShapeTopology(modernArrow?"line":kind, segments)) return null;
  const stroke = {
    points: segments[0]!,
    geometry: { type: "centerline", segments },
    color,
    opacity,
    widthPx,
    lineStyle,
    shape: { kind, ...shapeStyle },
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
  strokeWidth: number,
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

  const source=computeDrawnBoundaryShapePreviewGeometry({tool:kind,startX:start.x,startY:start.y,pointerX:end.x,pointerY:end.y,strokeWidth});
  if(source.outerBounds.width<=2||source.outerBounds.height<=2)return null;
  const minX=source.fabricProps.left,minY=source.fabricProps.top;
  const maxX=minX+(source.fabricProps.width??(source.fabricProps.rx??0)*2);
  const maxY=minY+(source.fabricProps.height??(source.fabricProps.ry??0)*2);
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
    xPct: round6(point.x / width),
    yPct: round6(point.y / height),
  };
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function polyShapeStroke({kind, points, color, widthPx, opacity=1,lineStyle="solid",shapeStyle}: {
 kind:"polygon"|"polyline";points:StrokePoint[];color:string;widthPx:number;opacity?:number;
 lineStyle?:AnnotationStroke["lineStyle"];shapeStyle?:import("@/lib/annotation-shape").ShapeStyle;
}):AnnotationStroke|null {
 const vertices=points.map(p=>({...p}));
 if(kind==="polygon"&&vertices.length&&!(vertices[0]!.xPct===vertices.at(-1)!.xPct&&vertices[0]!.yPct===vertices.at(-1)!.yPct))vertices.push({...vertices[0]!});
 const result=normalizeAnnotationStroke({points:vertices,geometry:{type:"centerline",segments:[vertices]},color,widthPx,opacity,lineStyle,shape:{kind,...shapeStyle}});
 return result.ok?result.value:null;
}
