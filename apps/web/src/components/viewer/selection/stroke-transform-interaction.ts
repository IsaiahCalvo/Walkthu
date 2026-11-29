import { turnPoint, snapRotationDegrees } from "./rotation";
import { readMarkSnapping } from "./mark-snapping";
import { svgScreenTransform } from "../svg-screen-transform";
import {
  clientPointToLocalFraction,
  unturnedScreenSize,
  viewRotationOf,
} from "../page-view-rotation";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  visibleGeometry,
  type CanonicalAnnotationStroke,
} from "../stroke-layer/geometry-eraser";
import { withFittedTextBoxHeight } from "../stroke-layer/text-box-layout";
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
};

export type StrokeHitRegion = {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
  angleDeg: number;
  clipPath?: string;
};

export function strokeHitRegions(
  stroke: CanonicalAnnotationStroke,
  pageWidth: number,
  pageHeight: number,
  screenToLocal: number,
): StrokeHitRegion[] {
  if (
    !Number.isFinite(pageWidth) ||
    !Number.isFinite(pageHeight) ||
    !Number.isFinite(screenToLocal) ||
    pageWidth <= 0 ||
    pageHeight <= 0 ||
    screenToLocal <= 0 ||
    !Number.isFinite(stroke.widthPx) ||
    stroke.widthPx <= 0
  ) {
    return [];
  }
  stroke = withFittedTextBoxHeight(stroke, pageWidth, pageHeight);
  if (stroke.textMarkup) {
    // A text highlight is picked anywhere on its bands.
    return stroke.textMarkup.quads.map((quad, index) => ({
      index,
      left: quad[0].xPct * pageWidth,
      top: quad[0].yPct * pageHeight,
      width: Math.max(1, (quad[1].xPct - quad[0].xPct) * pageWidth),
      height: Math.max(1, (quad[2].yPct - quad[0].yPct) * pageHeight),
      angleDeg: 0,
    }));
  }
  const geometry = visibleGeometry(stroke);
  if (!geometry) return [];
  if (stroke.text && geometry.type === "centerline" && geometry.segments[0]?.length) {
    // A text box is picked anywhere inside it, a callout also on its leader.
    const ring = geometry.segments[0];
    const xs = ring.map((point) => point.xPct * pageWidth);
    const ys = ring.map((point) => point.yPct * pageHeight);
    const box: StrokeHitRegion = {
      index: 0,
      left: Math.min(...xs),
      top: Math.min(...ys),
      width: Math.max(1, Math.max(...xs) - Math.min(...xs)),
      height: Math.max(1, Math.max(...ys) - Math.min(...ys)),
      angleDeg: 0,
    };
    if(stroke.rotationDeg) {
      const polygon = ring.map((_,i) => `${100*(xs[i]!-box.left)/box.width}% ${100*(ys[i]!-box.top)/box.height}%`).join(",");
      box.clipPath = `polygon(${polygon})`;
    }
    const leader = geometry.segments[1];
    if (!leader || leader.length < 2) return [box];
    return [
      box,
      ...strokeHitRegions(
        { ...stroke, text: undefined, points: leader, geometry: { type: "centerline", segments: [leader] } },
        pageWidth,
        pageHeight,
        screenToLocal,
      ).map((region, index) => ({ ...region, index: index + 1 })),
    ];
  }
  // The ink is page px wide; the grab band is never under 10 screen px.
  const hitHeight = Math.max(stroke.widthPx, 10 * screenToLocal);
  const chains =
    geometry.type === "centerline"
      ? geometry.segments.map((points) => ({ points, closed: false }))
      : geometry.polygons.flatMap((polygon) =>
          polygon.map((points) => ({ points, closed: true })),
        );
  const regions: StrokeHitRegion[] = [];
  const filled = stroke.shape?.fillColor && stroke.shape.fillColor !== "none" && (stroke.shape.fillOpacity ?? 1) > 0;
  if ((filled || stroke.image) && geometry.type === "centerline" && geometry.segments[0]?.length) {
    const ring = geometry.segments[0];
    const xs = ring.map(p => p.xPct * pageWidth), ys = ring.map(p => p.yPct * pageHeight);
    const left = Math.min(...xs), top = Math.min(...ys);
    const w = Math.max(...xs)-left, h = Math.max(...ys)-top;
    if (w > 0 && h > 0) {
      const polygon = ring.map((_,i) => `${100*(xs[i]!-left)/w}% ${100*(ys[i]!-top)/h}%`).join(",");
      regions.push({index:-1,left,top,width:w,height:h,angleDeg:0,clipPath:`polygon(${polygon})`});
    }
  }
  let regionIndex = 0;
  for (const chain of chains) {
    const points = chain.points.map((point) => ({
      x: point.xPct * pageWidth,
      y: point.yPct * pageHeight,
    }));
    if (
      points.some(
        (point) => !Number.isFinite(point.x) || !Number.isFinite(point.y),
      )
    ) {
      return [];
    }
    if (points.length === 1) {
      const point = points[0]!;
      regions.push({
        index: regionIndex++,
        left: point.x - hitHeight / 2,
        top: point.y - hitHeight / 2,
        width: hitHeight,
        height: hitHeight,
        angleDeg: 0,
      });
      continue;
    }
    const edgeCount = chain.closed ? points.length : points.length - 1;
    for (let index = 0; index < edgeCount; index += 1) {
      const start = points[index]!;
      const end = points[(index + 1) % points.length]!;
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length = Math.hypot(dx, dy);
      if (length <= 0.001) {
        regions.push({
          index: regionIndex++,
          left: start.x - hitHeight / 2,
          top: start.y - hitHeight / 2,
          width: hitHeight,
          height: hitHeight,
          angleDeg: 0,
        });
        continue;
      }
      regions.push({
        index: regionIndex++,
        left: start.x,
        top: start.y - hitHeight / 2,
        width: length,
        height: hitHeight,
        angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
      });
    }
  }
  return regions;
}

function pointInPolygon(px: number, py: number, polygon: ReadonlyArray<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i]!.x;
    const yi = polygon[i]!.y;
    const xj = polygon[j]!.x;
    const yj = polygon[j]!.y;
    const intersects = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function hitTestStrokeHitRegion(
  region: StrokeHitRegion,
  px: number,
  py: number,
): boolean {
  if (
    !Number.isFinite(px) ||
    !Number.isFinite(py) ||
    region.width <= 0 ||
    region.height <= 0
  ) {
    return false;
  }
  if (region.angleDeg !== 0) {
    const ox = region.left;
    const oy = region.top + region.height / 2;
    const rad = (region.angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = px - ox;
    const dy = py - oy;
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    return lx >= 0 && lx <= region.width && Math.abs(ly) <= region.height / 2;
  }
  if (
    px < region.left ||
    px > region.left + region.width ||
    py < region.top ||
    py > region.top + region.height
  ) {
    return false;
  }
  if (region.clipPath?.startsWith("polygon(") && region.clipPath.endsWith(")")) {
    const body = region.clipPath.slice("polygon(".length, -1);
    const vertices = body
      .split(",")
      .map((pair) => {
        const parts = pair.trim().split(/\s+/);
        const xPct = Number.parseFloat(parts[0] ?? "");
        const yPct = Number.parseFloat(parts[1] ?? "");
        if (!Number.isFinite(xPct) || !Number.isFinite(yPct)) return null;
        return {
          x: region.left + (xPct / 100) * region.width,
          y: region.top + (yPct / 100) * region.height,
        };
      })
      .filter((pt): pt is { x: number; y: number } => pt !== null);
    if (vertices.length >= 3) {
      return pointInPolygon(px, py, vertices);
    }
  }
  return true;
}

export function findHitAnnotationIdAtPoint(params: {
  annotations: ReadonlyArray<{ id: string; stroke: CanonicalAnnotationStroke }>;
  x: number;
  y: number;
  pageWidth: number;
  pageHeight: number;
  screenToLocal: number;
  skipIds?: ReadonlySet<string>;
}): string | null {
  const { annotations, x, y, pageWidth, pageHeight, screenToLocal, skipIds } = params;
  if (pageWidth <= 0 || pageHeight <= 0 || screenToLocal <= 0) return null;
  for (let i = annotations.length - 1; i >= 0; i -= 1) {
    const annotation = annotations[i]!;
    if (skipIds?.has(annotation.id)) continue;
    const regions = strokeHitRegions(annotation.stroke, pageWidth, pageHeight, screenToLocal);
    if (regions.some((region) => hitTestStrokeHitRegion(region, x, y))) {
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
  return Boolean(stroke.image || stroke.text);
}

function isResizeEdge(handle: ResizeHandle): handle is ResizeEdge {
  return handle === "mt" || handle === "mb" || handle === "ml" || handle === "mr";
}

export function transformForSession(
  session: TransformSession,
  current: { x: number; y: number },
  snapRotation: boolean,
  freeRotation = false,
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
    const anchor = edges[opposite[handle]];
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
  const anchor = corners[anchorKey[handle]];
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
