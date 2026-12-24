import { turnPoint, snapRotationDegrees } from "./rotation";
import { readMarkSnapping } from "./mark-snapping";
import { svgScreenTransform } from "../svg-screen-transform";
import {
  clientPointToLocalFraction,
  unturnedScreenSize,
  viewRotationOf,
} from "../page-view-rotation";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { hitTestStrokePath, strokeHitPaths, strokeHitSlop } from "./stroke-hit-paths";
import type { SelectionBBox, StrokeTransform } from "./stroke-selection-model";

export type ResizeCorner = "tl" | "tr" | "bl" | "br";
/** Survey's edge grabbers: they stretch one way only. */
export type ResizeEdge = "mt" | "mb" | "ml" | "mr";
export type ResizeHandle = ResizeCorner | ResizeEdge;

export type TransformSession = {
  annotationId: string;
  initialStroke: AnnotationStroke;
  start: { x: number; y: number };
  bbox: SelectionBBox;
  mode: "move" | "resize" | "rotate" | "tip" | "knee" | "vertex" | "line-handle";
  handle?: ResizeHandle;
  /** The polygon or polyline corner a "vertex" drag moves. */
  vertexIndex?: number;
  pointerId: number;
  clientStart?: { x: number; y: number };
};

export function findHitAnnotationIdAtPoint(params: {
  annotations: ReadonlyArray<{ id: string; stroke: CanonicalAnnotationStroke }>;
  x: number;
  y: number;
  pageWidth: number;
  pageHeight: number;
  screenToLocal: number;
  skipIds?: ReadonlySet<string>;
  pointerType?: string;
  cloudScale?: number;
}): string | null {
  const { annotations, x, y, pageWidth, pageHeight, screenToLocal, skipIds, pointerType = "mouse", cloudScale } = params;
  if (pageWidth <= 0 || pageHeight <= 0 || screenToLocal <= 0) return null;
  const slop = strokeHitSlop(pointerType, screenToLocal);
  for (let i = annotations.length - 1; i >= 0; i -= 1) {
    const annotation = annotations[i]!;
    if (skipIds?.has(annotation.id)) continue;
    const paths = strokeHitPaths(annotation.stroke, pageWidth, pageHeight, cloudScale);
    if (paths.some((path) => hitTestStrokePath(path, x, y, slop))) {
      return annotation.id;
    }
  }
  return null;
}

export function clientPointInSvg(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } | null {
  const screen = svgScreenTransform(svg);
  if (screen) {
    const determinant = screen.a * screen.d - screen.b * screen.c;
    if (Math.abs(determinant) > 1e-12) {
      const x = clientX - screen.e;
      const y = clientY - screen.f;
      return {
        x: (screen.d * x - screen.c * y) / determinant,
        y: (screen.a * y - screen.b * x) / determinant,
      };
    }
  }
  const matrix = svg.getScreenCTM?.();
  if (matrix && typeof svg.createSVGPoint === "function") {
    try {
      const point = svg.createSVGPoint();
      point.x = clientX;
      point.y = clientY;
      const local = point.matrixTransform(matrix.inverse());
      if (Number.isFinite(local.x) && Number.isFinite(local.y)) return local;
    } catch {
      // Detached or singular SVG matrices use the rect fallback.
    }
  }
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const rotation = viewRotationOf(svg);
  const size = unturnedScreenSize(rect, rotation);
  const width = svg.clientWidth || size.width;
  const height = svg.clientHeight || size.height;
  const { u, v } = clientPointToLocalFraction(rect, clientX, clientY, rotation);
  return { x: u * width, y: v * height };
}

/** Where a point in the SVG's own units sits on screen. */
export function svgPointToClient(
  svg: SVGSVGElement,
  x: number,
  y: number,
): { x: number; y: number } | null {
  const m = svgScreenTransform(svg);
  if (!m) return null;
  const client = { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
  return Number.isFinite(client.x) && Number.isFinite(client.y) ? client : null;
}

export function screenToLocalScale(svg: SVGSVGElement | null): number {
  const matrix = svg ? (svgScreenTransform(svg) ?? svg.getScreenCTM?.()) : null;
  if (!matrix) return 1;
  const xScale = Math.hypot(matrix.a, matrix.b);
  const yScale = Math.hypot(matrix.c, matrix.d);
  const average = (xScale + yScale) / 2;
  return Number.isFinite(average) && average > 0 ? 1 / average : 1;
}

export function resizeCornerPoints(
  bbox: SelectionBBox,
): Record<ResizeCorner, { x: number; y: number }> {
  return {
    tl: { x: bbox.left, y: bbox.top },
    tr: { x: bbox.left + bbox.width, y: bbox.top },
    bl: { x: bbox.left, y: bbox.top + bbox.height },
    br: { x: bbox.left + bbox.width, y: bbox.top + bbox.height },
  };
}

export function resizeEdgePoints(
  bbox: SelectionBBox,
): Record<ResizeEdge, { x: number; y: number }> {
  const cx = bbox.left + bbox.width / 2;
  const cy = bbox.top + bbox.height / 2;
  return {
    mt: { x: cx, y: bbox.top },
    mb: { x: cx, y: bbox.top + bbox.height },
    ml: { x: bbox.left, y: cy },
    mr: { x: bbox.left + bbox.width, y: cy },
  };
}

/** Pictures, stamps and text keep their proportions on a corner drag. */
export function cornerKeepsProportions(stroke: AnnotationStroke) {
  return Boolean(stroke.image || stroke.counter || stroke.text);
}

function isResizeEdge(handle: ResizeHandle): handle is ResizeEdge {
  return handle === "mt" || handle === "mb" || handle === "ml" || handle === "mr";
}

export function transformForSession(
  session: TransformSession,
  current: { x: number; y: number },
  snapRotation: boolean,
  freeRotation = false,
  /** Alt: the mark grows from its centre, both sides at once (Survey, Drawboard). */
  fromCentre = false,
): StrokeTransform {
  if (session.mode === "move") {
    return {
      kind: "move",
      dx: current.x - session.start.x,
      dy: current.y - session.start.y,
    };
  }
  const center = {
    x: session.bbox.left + session.bbox.width / 2,
    y: session.bbox.top + session.bbox.height / 2,
  };
  if (session.mode === "rotate") {
    const startAngle = Math.atan2(
      session.start.y - center.y,
      session.start.x - center.x,
    );
    const currentAngle = Math.atan2(current.y - center.y, current.x - center.x);
    const prior = session.initialStroke.rotationDeg ?? 0;
    const angleDeg = snapRotationDegrees(prior + (currentAngle-startAngle) * 180 / Math.PI, snapRotation, freeRotation, readMarkSnapping()) - prior;
    return { kind: "rotate", angleDeg, cx: center.x, cy: center.y };
  }

  const frameAngle = session.initialStroke.rotationDeg ?? 0;
  current = turnPoint(current,center,-frameAngle);
  const handle = session.handle ?? "br";
  if (isResizeEdge(handle)) {
    const edges = resizeEdgePoints(session.bbox);
    const opposite: Record<ResizeEdge, ResizeEdge> = { mt: "mb", mb: "mt", ml: "mr", mr: "ml" };
    const start = edges[handle];
    const anchor = fromCentre ? center : edges[opposite[handle]];
    const vertical = handle === "mt" || handle === "mb";
    const scale = vertical
      ? Math.max(0.05, (current.y - anchor.y) / (start.y - anchor.y))
      : Math.max(0.05, (current.x - anchor.x) / (start.x - anchor.x));
    return {
      kind: "resize",
      anchorX: turnPoint(anchor,center,frameAngle).x,
      anchorY: turnPoint(anchor,center,frameAngle).y,
      ...(frameAngle ? {frameAngle} : {}),
      scaleX: vertical ? 1 : scale,
      scaleY: vertical ? scale : 1,
    };
  }
  const corners = resizeCornerPoints(session.bbox);
  const anchorKey: Record<ResizeCorner, ResizeCorner> = {
    tl: "br",
    tr: "bl",
    bl: "tr",
    br: "tl",
  };
  const start = corners[handle];
  const anchor = fromCentre ? center : corners[anchorKey[handle]];
  const scaleX = Math.max(0.05, (current.x - anchor.x) / (start.x - anchor.x));
  const scaleY = Math.max(0.05, (current.y - anchor.y) / (start.y - anchor.y));
  // Survey: a corner stretches freely; Shift keeps the proportions by
  // following the bigger move. Pictures and stamps always keep them.
  const keep = snapRotation || cornerKeepsProportions(session.initialStroke);
  const scale = Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
  return {
    kind: "resize",
    anchorX: turnPoint(anchor,center,frameAngle).x,
    anchorY: turnPoint(anchor,center,frameAngle).y,
    ...(frameAngle ? {frameAngle} : {}),
    scaleX: keep ? scale : scaleX,
    scaleY: keep ? scale : scaleY,
  };
}
