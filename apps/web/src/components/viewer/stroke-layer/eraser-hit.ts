import {lineCurvePoints} from './line-edit-model';
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { canonicalGeometry } from "./geometry-eraser";
import type { StrokePoint } from "./stroke-path";
import {clientPointInSvg} from "../selection/stroke-transform-interaction";

type Point = { x: number; y: number };
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function segmentsTouch(a: Point, b: Point, c: Point, d: Point, radius: number): boolean {
  const cross = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return true;
  return Math.min(distanceToSegment(a, c, d), distanceToSegment(b, c, d), distanceToSegment(c, a, b), distanceToSegment(d, a, b)) <= radius;
}
export function pointInPolygonRing(p: Point, ring: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
export function eraserTouchesStroke(stroke: AnnotationStroke, points: StrokePoint[], radius: number, width: number, height: number): boolean {
  const geometry = canonicalGeometry(stroke);
  if (!geometry || !points.length || stroke.pageScale) return false;
  const pixel = (p: StrokePoint) => ({ x: p.xPct * width, y: p.yPct * height });
  const sweep = points.map(pixel);
  const curve=lineCurvePoints(stroke,width,height);
  const paths = curve?[curve]:(geometry.type === "centerline" ? geometry.segments : geometry.polygons.flat()).map(path => path.map(pixel));
  const polygons = geometry.type === "outline" ? geometry.polygons.map(polygon => polygon.map(ring => ring.map(pixel))) : [];
  const tolerance = radius + (geometry.type === "centerline" && !stroke.text ? stroke.widthPx / 2 : 0);
  for (let i = 0; i < sweep.length; i++) {
    const a = sweep[Math.max(0, i - 1)]!, b = sweep[i]!;
    if ((stroke.text || (stroke.shape?.fillColor&&stroke.shape.fillColor!=="none"&&(stroke.shape.fillOpacity??1)>0)) && paths[0] && (pointInPolygonRing(a, paths[0]) || pointInPolygonRing(b, paths[0]))) return true;
    if (polygons.some(polygon => pointInPolygonRing(a, polygon[0]!) && !polygon.slice(1).some(ring => pointInPolygonRing(a, ring)))) return true;
    for (const path of paths) {
      for (let j = 0; j < path.length; j++) {
        const start = j === 0 && geometry.type === "outline" ? path[path.length - 1]! : path[Math.max(0, j - 1)]!;
        if (segmentsTouch(a, b, start, path[j]!, tolerance)) return true;
      }
    }
  }
  return false;
}

// Pan resolves the same stored geometry as erase, but a closed shape's body
// also owns its interior. Keep that hit policy separate from erase semantics.
export function annotationContainsPoint(stroke: AnnotationStroke, point: StrokePoint, width: number, height: number): boolean {
  if (stroke.pageScale || (stroke.opacity <= 0&&!(stroke.shape?.fillColor&&stroke.shape.fillColor!=="none"&&(stroke.shape.fillOpacity??1)>0))) return false;
  if (eraserTouchesStroke(stroke, [point], 0, width, height)) return true;
  if (stroke.shape?.kind !== "rect" && stroke.shape?.kind !== "ellipse" && stroke.shape?.kind !== "polygon") return false;
  const geometry = canonicalGeometry(stroke);
  const ring = geometry?.type === "centerline" ? geometry.segments[0] : null;
  return Boolean(ring && pointInPolygonRing({ x: point.xPct * width, y: point.yPct * height }, ring.map(value => ({ x: value.xPct * width, y: value.yPct * height }))));
}

export function nodesTouchedByEraser(svg: SVGSVGElement, points: StrokePoint[], radius: number): string[] {
  const page = svg.getBoundingClientRect();
  if (!page.width || !page.height) return [];
  const width=svg.clientWidth||page.width,height=svg.clientHeight||page.height;
  const unit = (value: number) => Math.max(0, Math.min(1, value));
  return Array.from(svg.parentElement?.querySelectorAll<HTMLElement>('[data-pin-id][role="button"]') ?? []).flatMap(node => {
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) return [];
    const corners=[{x:box.left,y:box.top},{x:box.right,y:box.top},{x:box.right,y:box.bottom},{x:box.left,y:box.bottom},{x:box.left,y:box.top}].map(point=>{const local=clientPointInSvg(svg,point.x,point.y);return local?{xPct:unit(local.x/width),yPct:unit(local.y/height)}:null;});
    if(corners.some(point=>point===null))return [];
    const hit = eraserTouchesStroke({ points: corners as StrokePoint[], color: "#000000", widthPx: 1, opacity: 1, text: { kind: "text", value: "Node", fontSizePx: 12 } }, points, radius, width, height);
    return hit && node.dataset.pinId ? [node.dataset.pinId] : [];
  });
}
