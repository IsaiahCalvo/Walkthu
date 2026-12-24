/**
 * The points of a PDF's own line, polyline or polygon, which a person can drag
 * (Survey). An edit keeps them in the mark's style as x, y, x, y, each a part
 * (0 to 1) of the mark's own box, so they move, stretch and turn with it.
 * A line has its two ends, and a point between them once it is bent.
 */
import { getPointOnCurve } from "@/vendor/survey-viewer/src/utils/lineGeometry";
import type { XY } from "./appearance-paths";

export type PointKind = "line" | "polyline" | "polygon";
const LEAST = { line: 2, polyline: 2, polygon: 3 } as const;
export const MAX_MARK_POINTS = 500;
/** A flat mark still gets a box, so nothing is stretched from nothing. Page px. */
const LEAST_BOX = 12;

export function pointKind(subtype: string): PointKind | null {
  const name = subtype.toLowerCase();
  return name === "line" || name === "polyline" || name === "polygon" ? name : null;
}

export function validMarkPoints(value: unknown): value is number[] {
  return Array.isArray(value) && value.length >= 4 && value.length <= MAX_MARK_POINTS * 2 && value.length % 2 === 0 &&
    value.every((part) => typeof part === "number" && part >= 0 && part <= 1);
}

/** The path through a mark's points. A bent line passes through its middle point. */
export function pathThroughPoints(kind: PointKind, points: readonly XY[]): XY[] {
  if (kind !== "line" || points.length !== 3) return [...points];
  const [start, middle, end] = points as [XY, XY, XY];
  return Array.from({ length: 33 }, (_, index) => getPointOnCurve(start, end, middle, index / 32));
}

const inBox = (flat: readonly number[], width: number, height: number): XY[] =>
  Array.from({ length: flat.length / 2 }, (_, i) => ({ x: flat[i * 2]! * width, y: flat[i * 2 + 1]! * height }));

/** The path an edit's points give a mark of this size, or null when it has none. */
export function savedPointsPath(
  subtype: string,
  points: readonly number[] | undefined,
  width: number,
  height: number,
): XY[] | null {
  const kind = pointKind(subtype);
  return kind && points && points.length / 2 >= LEAST[kind] ? pathThroughPoints(kind, inBox(points, width, height)) : null;
}

type Placed = { subtype: string; left: number; top: number; width: number; height: number; rotation: number };

const turned = (point: XY, center: XY, degrees: number): XY => {
  const angle = (degrees * Math.PI) / 180;
  const x = point.x - center.x, y = point.y - center.y;
  return {
    x: center.x + x * Math.cos(angle) - y * Math.sin(angle),
    y: center.y + x * Math.sin(angle) + y * Math.cos(angle),
  };
};

/**
 * A mark's points on its page. `path` is its path in its own box before any
 * point was dragged. Null when it has no one path to take hold of.
 */
export function markPointsOnPage(
  mark: Placed & { style?: { points?: number[] } },
  paths: readonly (readonly XY[])[],
): { kind: PointKind; points: XY[] } | null {
  const kind = pointKind(mark.subtype);
  if (!kind) return null;
  const saved = mark.style?.points;
  let own = saved ? inBox(saved, mark.width, mark.height) : paths.length === 1 ? [...paths[0]!] : [];
  if (kind === "polygon" && own.length > 1) {
    const first = own[0]!, last = own.at(-1)!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) own = own.slice(0, -1);
  }
  if (own.length < LEAST[kind] || own.length > MAX_MARK_POINTS || (kind === "line" && own.length > (saved ? 3 : 2))) return null;
  const center = { x: mark.width / 2, y: mark.height / 2 };
  return {
    kind,
    points: own.map((point) => {
      const at = turned(point, center, mark.rotation);
      return { x: mark.left + at.x, y: mark.top + at.y };
    }),
  };
}

/** The box and saved points for a mark with these points on the page, or null when it would leave the page. */
export function placeMarkPoints(kind: PointKind, points: readonly XY[], pageWidth: number, pageHeight: number) {
  if (points.length < LEAST[kind] || points.length > MAX_MARK_POINTS) return null;
  const path = pathThroughPoints(kind, points);
  const side = (values: readonly number[], page: number) => {
    const from = Math.min(...values), to = Math.max(...values);
    if (!(from >= -1e-6 && to <= page + 1e-6)) return null;
    const size = Math.min(page, Math.max(to - from, LEAST_BOX));
    return { from: Math.max(0, Math.min(page - size, (from + to - size) / 2)), size };
  };
  const x = side(path.map((point) => point.x), pageWidth);
  const y = side(path.map((point) => point.y), pageHeight);
  if (!x || !y) return null;
  const part = (value: number, { from, size }: { from: number; size: number }) =>
    Math.round(Math.max(0, Math.min(1, (value - from) / size)) * 1e6) / 1e6;
  return {
    left: x.from, top: y.from, width: x.size, height: y.size, rotation: 0,
    points: points.flatMap((point) => [part(point.x, x), part(point.y, y)]),
  };
}
