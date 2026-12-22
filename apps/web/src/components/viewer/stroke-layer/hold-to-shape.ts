import { fitStroke, fittedPreviewPoints, type SmartInkPoint, type SmartInkFit } from "@/lib/markup-geometry/smart-ink";
import { turnHeldShapeOutline } from "@/vendor/survey-viewer/src/utils/heldShapeAdjust.js";

export const HOLD_TO_SHAPE_MS = 450;
export const HOLD_TO_SHAPE_STILL_PX = 6;

type Point = SmartInkPoint;
/** `angle`: a held rect or ellipse turned about its centre (Survey heldShapeAdjust.js). */
export type HeldShape = (SmartInkFit & { angle?: number }) |
  { kind: "arrow"; start: Point; end: Point } |
  { kind: "triangle"; vertices: [Point, Point, Point] };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const delta = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });

function segmentError(point: Point, start: Point, end: Point) {
  const axis = delta(end, start);
  const offset = delta(point, start);
  const position = Math.max(0, Math.min(1, dot(offset, axis) / (dot(axis, axis) || 1)));
  return Math.hypot(offset.x - axis.x * position, offset.y - axis.y * position);
}

function corners(points: readonly Point[], tolerance: number, maxCorners: number): Point[] {
  const keep = [0, points.length - 1];
  for (let i = 0; i < keep.length - 1;) {
    const left = keep[i]!;
    const right = keep[i + 1]!;
    let best = tolerance;
    let split = -1;
    for (let j = left + 1; j < right; j++) {
      const error = segmentError(points[j]!, points[left]!, points[right]!);
      if (error > best) {
        best = error;
        split = j;
      }
    }
    if (split < 0) i++;
    else {
      keep.splice(i + 1, 0, split);
      if (keep.length > maxCorners) return [];
    }
  }
  return keep.map((index) => points[index]!);
}

function fitArrow(points: readonly Point[], tolerance: number): HeldShape | null {
  const [start, tip, wing, returnTip, otherWing] = corners(points, tolerance, 5);
  if (!start || !tip || !wing || !returnTip || !otherWing) return null;
  const length = distance(start, tip);
  if (length < 20 || distance(tip, returnTip) > tolerance * 1.5) return null;
  const axis = delta(tip, start);
  const offsets = [delta(wing, tip), delta(otherWing, tip)];
  const sides = offsets.map((offset) => (axis.x * offset.y - axis.y * offset.x) / length);
  if (sides[0]! * sides[1]! >= 0) return null;
  if (!offsets.every((offset, index) => {
    const back = -dot(offset, axis) / length;
    const side = Math.abs(sides[index]!);
    return back > length * 0.06 && back < length * 0.5 &&
      side > back * 0.25 && side < back * 1.6;
  })) return null;
  return { kind: "arrow", start, end: tip };
}

function fitTriangle(points: readonly Point[], size: number, tolerance: number): HeldShape | null {
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (distance(first, last) > size * 0.16) return null;
  const ring = corners([...points.slice(0, -1), first], tolerance, 5).slice(0, -1);
  if (ring.length === 4 && segmentError(ring[0]!, ring[3]!, ring[1]!) <= tolerance * 1.5) {
    ring.shift();
  }
  if (ring.length !== 3) return null;
  const [a, b, c] = ring as [Point, Point, Point];
  const ab = delta(b, a);
  const ac = delta(c, a);
  if (Math.abs(ab.x * ac.y - ab.y * ac.x) < size * size * 0.2) return null;
  const perimeter = distance(a, b) + distance(b, c) + distance(c, a);
  let length = 0;
  for (let i = 1; i < points.length; i++) length += distance(points[i - 1]!, points[i]!);
  if (length > perimeter * 1.25 || length < perimeter * 0.8) return null;
  return { kind: "triangle", vertices: [a, b, c] };
}

export function fitHeldStroke(points: readonly Point[]): HeldShape | null {
  if (points.length < 2) return null;
  const basic = fitStroke(points);
  if (basic?.kind === "line") return basic;
  const start = points[0]!;
  const size = points.reduce((max, point) => Math.max(max, distance(start, point)), 0);
  if (size < 20) return null;
  const tolerance = Math.max(2, size * 0.045);
  return fitArrow(points, tolerance) ?? fitTriangle(points, size, tolerance) ?? basic;
}

export function heldShapePreview(fit: HeldShape): Point[] | null {
  if (fit.kind === "triangle") return [...fit.vertices, fit.vertices[0]];
  if (fit.kind === "arrow") {
    const { start, end } = fit;
    const length = distance(start, end);
    const head = Math.min(12, length * 0.25);
    const x = (end.x - start.x) / length * head;
    const y = (end.y - start.y) / length * head;
    return [start, end, { x: end.x - x + y / 2, y: end.y - y - x / 2 },
      end, { x: end.x - x - y / 2, y: end.y - y + x / 2 }];
  }
  const outline = fittedPreviewPoints(fit);
  return outline ? turnHeldShapeOutline(outline, fit) : null;
}
