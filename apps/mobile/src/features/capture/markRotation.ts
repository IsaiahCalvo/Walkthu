import { markLines } from "./markLines";
import { markPoint, type MarkPoint, type MarkStroke } from "./marks";
import type { MarkView } from "./adjustMarkGeometry";
import { turnPoint } from "@/lib/planLayout";

export function degrees(angle: number) {
  return ((Math.round(angle * 100) % 36000 + 36000) % 36000) / 100;
}

// Use the same oriented bounding box as web. Work in page units so
// circles stay round on both landscape and portrait plans.
export function rotationCenter(stroke: MarkStroke, { width, height }: MarkView) {
  const a = (stroke.rotationDeg ?? 0) * Math.PI / 180;
  const c = Math.cos(a), s = Math.sin(a);
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  // Web frames the visible quadratic, including extrema between its endpoints.
  const path = markLines(stroke, width, height).paths[0]!;
  for (const p of path) {
    const x = p.xPct * width, y = p.yPct * height;
    const u = x * c + y * s, v = y * c - x * s;
    l = Math.min(l, u); r = Math.max(r, u);
    t = Math.min(t, v); b = Math.max(b, v);
  }
  return { x: ((l + r) * c - (t + b) * s) / 2, y: ((l + r) * s + (t + b) * c) / 2 };
}

export function rotateMark(stroke: MarkStroke, angle: number, view: MarkView): MarkStroke | null {
  const { width, height } = view;
  if (stroke.locked || stroke.text || ![angle, width, height].every(Number.isFinite) ||
    width <= 0 || height <= 0 || (stroke.geometry && stroke.geometry.segments.length !== 1)) return null;
  const rotationDeg = degrees(angle);
  if (rotationDeg === (stroke.rotationDeg ?? 0)) return stroke;
  const center = rotationCenter(stroke, view);
  const a = (rotationDeg - (stroke.rotationDeg ?? 0)) * Math.PI / 180;
  const c = Math.cos(a), s = Math.sin(a);
  let outside = false;
  function turn(p: MarkPoint) {
    const x = p.xPct * width - center.x, y = p.yPct * height - center.y;
    const u = (center.x + x * c - y * s) / width, v = (center.y + y * c + x * s) / height;
    if (Math.min(u, v) < -1e-9 || Math.max(u, v) > 1 + 1e-9) outside = true;
    return markPoint(u, v);
  }
  const points = stroke.points.map(turn);
  const shape = stroke.shape;
  const updated = shape && "midpoint" in shape && shape.midpoint ? { ...shape, midpoint: turn(shape.midpoint) } : shape;
  if (outside) return null;
  const { rotationDeg: _old, ...rest } = stroke;
  const next: MarkStroke = { ...rest, ...(rotationDeg ? { rotationDeg } : {}), points, geometry: { type: "centerline", segments: [points] },
    ...(updated && { shape: updated }) };
  // Endpoints and midpoint can be on the page while the curve leaves it.
  // Web can't select that result, even for a later move back onto the page.
  if (updated && "midpoint" in updated && updated.midpoint &&
      markLines(next, width, height).paths[0]!.some(p => !(p.xPct >= 0 && p.xPct <= 1 && p.yPct >= 0 && p.yPct <= 1))) return null;
  return next;
}

export function rotationHandle(stroke: MarkStroke, view: MarkView, zoom: { x: number; y: number; scale: number },
  page: {width: number; height: number}, box: {width: number; height: number}) {
  const center = rotationCenter(stroke, view);
  const pivot = turnPoint(center.x / view.width, center.y / view.height, view.rotation);
  return rotationPosition(pivot, (stroke.rotationDeg ?? 0) + view.rotation, zoom, page, box);
}

export function rotationPosition(pivot: {x: number; y: number}, angleDeg: number,
  zoom: {x: number; y: number; scale: number}, page: {width: number; height: number}, box: {width: number; height: number}) {
  "worklet";
  const cx = pivot.x * page.width * zoom.scale + zoom.x;
  const cy = pivot.y * page.height * zoom.scale + zoom.y;
  const radius = Math.min(88, Math.min(box.width, box.height) / 3);
  const angle = (angleDeg - 90) * Math.PI / 180;
  // Pick a reachable side if the usual position would be outside the viewport.
  for (let i = 0; i < 4; i++) {
    const a = angle + i * Math.PI / 2;
    const x = cx + radius * Math.cos(a), y = cy + radius * Math.sin(a);
    if (x >= 22 && x <= box.width - 22 && y >= 22 && y <= box.height - 134) return { x, y, cx, cy };
  }
  return null;
}
