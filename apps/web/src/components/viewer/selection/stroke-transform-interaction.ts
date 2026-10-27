import {resizeGrabOffset,signedLocalGrabDelta} from '../survey/utils/offsetPreservingResize';
import { svgScreenTransform } from "../svg-screen-transform";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  canonicalGeometry,
  type CanonicalAnnotationStroke,
} from "../stroke-layer/geometry-eraser";
import type { SelectionBBox, StrokeTransform } from "./stroke-selection-model";

import { isAnnotationSnapFree, snapMoveBox, snapResizePoint, snapRotationDegrees, snapThreshold, type SnapBox } from "../survey/view-options/utils/snapGuides";

export type ResizeCorner = "tl" | "tr" | "bl" | "br";
export type ResizeHandle=ResizeCorner|"mt"|"mb"|"ml"|"mr";

export type TransformSession = {
  annotationId: string;
  initialStroke: AnnotationStroke;
  start: { x: number; y: number };
  bbox: SelectionBBox;
  mode: "move" | "resize" | "rotate";
  handle?: ResizeHandle;
  pointerId: number;
  pageWidth?: number;
  pageHeight?: number;
};

export type StrokeHitRegion = {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
  angleDeg: number;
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
  const geometry = canonicalGeometry(stroke);
  if (!geometry) return [];
  const hitHeight = Math.max(stroke.widthPx, 10 * screenToLocal);
  if (stroke.text && geometry.type === "centerline") {
    const box = geometry.segments[0];
    if (!box || box.length < 4) return [];
    const origin = box[0]!, right = box[1]!, bottom = box[3]!;
    const dx = (right.xPct - origin.xPct) * pageWidth;
    const dy = (right.yPct - origin.yPct) * pageHeight;
    const rectangle = [{
      index: 0, left: origin.xPct * pageWidth, top: origin.yPct * pageHeight,
      width: Math.hypot(dx, dy), height: Math.hypot((bottom.xPct - origin.xPct) * pageWidth, (bottom.yPct - origin.yPct) * pageHeight),
      angleDeg: Math.atan2(dy, dx) * 180 / Math.PI,
    }];
    const leader = stroke.text.kind === "callout" ? geometry.segments.slice(1) : [];
    return [...rectangle, ...leader.flatMap(segment => strokeHitRegions({ ...stroke, text: undefined,
      points: segment, geometry: { type: "centerline", segments: [segment] } }, pageWidth, pageHeight, screenToLocal))
      .map((region, index) => ({ ...region, index: index + 1 }))];
  }
  const chains =
    geometry.type === "centerline"
      ? geometry.segments.map((points) => ({ points, closed: false }))
      : geometry.polygons.flatMap((polygon) =>
          polygon.map((points) => ({ points, closed: true })),
        );
  const regions: StrokeHitRegion[] = [];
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

export function clientPointInSvg(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } | null {
  const screen = svgScreenTransform(svg);
  if (screen) {
    const determinant = screen.a * screen.d - screen.b * screen.c;
    if (Math.abs(determinant) > 1e-12) {
      const x = clientX - screen.e, y = clientY - screen.f;
      return { x: (screen.d * x - screen.c * y) / determinant, y: (screen.a * y - screen.b * x) / determinant };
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
  const width = svg.clientWidth || rect.width;
  const height = svg.clientHeight || rect.height;
  return {
    x: ((clientX - rect.left) / rect.width) * width,
    y: ((clientY - rect.top) / rect.height) * height,
  };
}

export function screenToLocalScale(svg: SVGSVGElement | null): number {
  const matrix = svg ? svgScreenTransform(svg) ?? svg.getScreenCTM?.() : null;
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

export function strokeOrientationDegrees(stroke: AnnotationStroke, width: number, height: number): number {
  if (!stroke.shape && !stroke.text) return 0;
  const geometry = canonicalGeometry(stroke);
  const points = geometry?.type === "centerline" ? geometry.segments[0] : undefined;
  if (!points || points.length < 2) return 0;
  const first = points[0]!;
  if (stroke.shape?.kind === "ellipse") {
    const opposite = points[Math.floor((points.length - 1) / 2)]!;
    return Math.atan2((first.yPct - opposite.yPct) * height, (first.xPct - opposite.xPct) * width) * 180 / Math.PI;
  }
  const next = points.find(point => point.xPct !== first.xPct || point.yPct !== first.yPct);
  return next ? Math.atan2((next.yPct - first.yPct) * height, (next.xPct - first.xPct) * width) * 180 / Math.PI : 0;
}

export function transformForSession(
  session: TransformSession,
  current: { x: number; y: number },
  snapRotation: boolean,
  snapping?: { targets: SnapBox[]; inverseScale: number; altKey?: boolean },
): StrokeTransform {
  const free = !snapping || isAnnotationSnapFree(snapping);
  const threshold = snapping ? snapThreshold(snapping.inverseScale) : 0;
  if (session.mode === "move") {
    const dx = current.x - session.start.x, dy = current.y - session.start.y;
    const offset = free ? { dx: 0, dy: 0 } : snapMoveBox({ ...session.bbox, left: session.bbox.left + dx, top: session.bbox.top + dy }, snapping!.targets, threshold);
    return { kind: "move", dx: dx + offset.dx, dy: dy + offset.dy };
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
    let angleDeg = ((currentAngle - startAngle) * 180) / Math.PI;
    if (snapRotation) angleDeg = Math.round(angleDeg / 15) * 15;
    else if (snapping) {
      const initialAngle = strokeOrientationDegrees(session.initialStroke, session.pageWidth ?? 1, session.pageHeight ?? 1);
      angleDeg = snapRotationDegrees(initialAngle + angleDeg, { free: Boolean(snapping.altKey), magnet: !free }) - initialAngle;
    }
    return { kind: "rotate", angleDeg, cx: center.x, cy: center.y };
  }

  const handle = session.handle ?? "br";
  const bbox=session.bbox;
  const corners:Record<ResizeHandle,{x:number;y:number}>={...resizeCornerPoints(bbox),mt:{x:bbox.left+bbox.width/2,y:bbox.top},mb:{x:bbox.left+bbox.width/2,y:bbox.top+bbox.height},ml:{x:bbox.left,y:bbox.top+bbox.height/2},mr:{x:bbox.left+bbox.width,y:bbox.top+bbox.height/2}};
  const anchorKey: Record<ResizeHandle, ResizeHandle> = {
    tl: "br",
    tr: "bl",
    bl: "tr",
    br: "tl",mt:"mb",mb:"mt",ml:"mr",mr:"ml",
  };
  const start = corners[handle];
  const anchor = corners[anchorKey[handle]];
  if (!free) current = snapResizePoint(current, handle, snapping!.targets, threshold);
  const cloud=session.initialStroke.lineStyle==='cloud';
  const frame={handleId:handle,anchorX:anchor.x,anchorY:anchor.y,centerX:center.x,centerY:center.y,width:bbox.width,height:bbox.height};
  const offset=cloud?resizeGrabOffset({...frame,pointerX:session.start.x,pointerY:session.start.y}):{dx:0,dy:0};
  const delta=signedLocalGrabDelta({...frame,pointerX:current.x,pointerY:current.y});
  const scaleX = start.x===anchor.x?1:Math.max(0.05, (delta.dx-offset.dx) / bbox.width);
  const scaleY = start.y===anchor.y?1:Math.max(0.05, (delta.dy-offset.dy) / bbox.height);
  const scale = Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
  return {
    kind: "resize",
    anchorX: anchor.x,
    anchorY: anchor.y,
    scaleX: handle==="mt"||handle==="mb"?1:scale,
    scaleY: handle==="ml"||handle==="mr"?1:scale,
  };
}
