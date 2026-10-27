import { getSolidStrokePoints, getSvgPathFromStroke } from "@blocksuite/global/gfx";
import { diff, type Geometry } from "martinez-polygon-clipping";

/** Closed rings, with an exterior followed by its holes, in native ink-local coordinates. */
export type InkPolygons = number[][][][];

export const MAX_INK_VERTICES = 32_768;
export const MAX_INK_RINGS = 128;
export const MAX_INK_POLYGONS = 64;
export const INK_FLATTEN_TOLERANCE = .05;
const COORDINATE_LIMIT = 10_000_000;
const MAX_INK_POINTS = 100_000;
const MAX_CLIPPING_WORK = 8_000_000;
const AREA_EPSILON = 1e-8;
type Point = [number, number];

const coordinate = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= COORDINATE_LIMIT;
const point = (value: unknown): value is Point => Array.isArray(value) && value.length === 2 && value.every(coordinate);
const samePoint = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];

function ringArea(ring: number[][]): number {
  // Translate to the first vertex before summing, avoiding cancellation for
  // tiny cuts on strokes far from the document origin.
  const [ox, oy] = ring[0];
  let sum = 0;
  for (let i = 1; i < ring.length; i++) sum += (ring[i - 1][0] - ox) * (ring[i][1] - oy) - (ring[i][0] - ox) * (ring[i - 1][1] - oy);
  return Math.abs(sum / 2);
}

function area(polygons: InkPolygons): number {
  return polygons.reduce((total, polygon) => total + ringArea(polygon[0]) - polygon.slice(1).reduce((holes, ring) => holes + ringArea(ring), 0), 0);
}

function winding(at: readonly number[], ring: number[][]): number {
  let value = 0;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    const side = (b[0] - a[0]) * (at[1] - a[1]) - (at[0] - a[0]) * (b[1] - a[1]);
    if (a[1] <= at[1] && b[1] > at[1] && side > 0) value++;
    else if (a[1] > at[1] && b[1] <= at[1] && side < 0) value--;
  }
  return value;
}

type OutlineEdge = { a: Point; b: Point; index: number; left: number; right: number; top: number; bottom: number; split: { t: number; p: Point }[] };
type OutlineNode = { p: Point; id: number; outgoing: OutlineHalfEdge[] };
type OutlineHalfEdge = { from: OutlineNode; to: OutlineNode; twin: OutlineHalfEdge; order: number; face: number; visited: boolean };

/** Native SVG uses nonzero fill; Martinez requires simple polygon boundaries. */
function nonzeroPolygons(original: Point[]): InkPolygons | null {
  const snap = (p: Point): Point => [Math.round(p[0] * 1e7) / 1e7, Math.round(p[1] * 1e7) / 1e7];
  const ring = original.map(snap).filter((p, i, all) => !i || !samePoint(p, all[i - 1]));
  if (!samePoint(ring[0], ring[ring.length - 1])) ring.push([...ring[0]]);
  const edges: OutlineEdge[] = ring.slice(1).map((b, index) => {
    const a = ring[index];
    return { a, b, index, left: Math.min(a[0], b[0]), right: Math.max(a[0], b[0]), top: Math.min(a[1], b[1]), bottom: Math.max(a[1], b[1]), split: [{ t: 0, p: a }, { t: 1, p: b }] };
  });
  let work = 0, splits = edges.length * 2, crossing = false;
  let active: OutlineEdge[] = [];
  const add = (edge: OutlineEdge, t: number, p: Point) => {
    edge.split.push({ t: Math.max(0, Math.min(1, t)), p });
    return ++splits <= MAX_INK_VERTICES * 4;
  };
  for (const edge of [...edges].sort((a, b) => a.left - b.left)) {
    active = active.filter(other => other.right >= edge.left);
    for (const other of active) {
      if (++work > MAX_CLIPPING_WORK) return null;
      if (other.bottom < edge.top || other.top > edge.bottom) continue;
      const rx = edge.b[0] - edge.a[0], ry = edge.b[1] - edge.a[1];
      const sx = other.b[0] - other.a[0], sy = other.b[1] - other.a[1];
      const qx = other.a[0] - edge.a[0], qy = other.a[1] - edge.a[1];
      const denominator = rx * sy - ry * sx;
      const adjacent = Math.abs(edge.index - other.index) === 1 || Math.abs(edge.index - other.index) === edges.length - 1;
      if (Math.abs(denominator) > Math.hypot(rx, ry) * Math.hypot(sx, sy) * 1e-12) {
        const t = (qx * sy - qy * sx) / denominator, u = (qx * ry - qy * rx) / denominator;
        if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) continue;
        if (adjacent && (t <= 1e-9 || t >= 1 - 1e-9) && (u <= 1e-9 || u >= 1 - 1e-9)) continue;
        crossing = true;
        const p = snap([edge.a[0] + rx * t, edge.a[1] + ry * t]);
        if (!add(edge, t, p) || !add(other, u, p)) return null;
      } else if (Math.abs(qx * ry - qy * rx) <= Math.hypot(rx, ry) * 1e-7) {
        const length = rx * rx + ry * ry, otherLength = sx * sx + sy * sy;
        if (!length || !otherLength) continue;
        const values = [other.a, other.b].map(p => ((p[0] - edge.a[0]) * rx + (p[1] - edge.a[1]) * ry) / length);
        if (Math.min(1, Math.max(...values)) - Math.max(0, Math.min(...values)) <= 1e-9) continue;
        crossing = true;
        for (const [p, t] of [[other.a, values[0]], [other.b, values[1]]] as const) if (t > 0 && t < 1 && !add(edge, t, p)) return null;
        for (const p of [edge.a, edge.b]) {
          const t = ((p[0] - other.a[0]) * sx + (p[1] - other.a[1]) * sy) / otherLength;
          if (t > 0 && t < 1 && !add(other, t, p)) return null;
        }
      }
    }
    active.push(edge);
  }
  if (!crossing) return isValidInkPolygons([[ring]]) ? [[ring]] : null;

  const nodes = new Map<string, OutlineNode>(), halfEdges: OutlineHalfEdge[] = [], unique = new Set<string>();
  const node = (p: Point) => {
    const key = `${p[0]},${p[1]}`;
    let value = nodes.get(key);
    if (!value) { value = { p, id: nodes.size, outgoing: [] }; nodes.set(key, value); }
    return value;
  };
  for (const edge of edges) {
    const points = edge.split.sort((a, b) => a.t - b.t).map(part => part.p);
    for (let i = 1; i < points.length; i++) {
      const from = node(points[i - 1]), to = node(points[i]);
      if (from === to) continue;
      const key = `${Math.min(from.id, to.id)},${Math.max(from.id, to.id)}`;
      if (unique.has(key)) continue;
      unique.add(key);
      if (unique.size > MAX_INK_VERTICES || nodes.size > MAX_INK_VERTICES) return null;
      const forward = { from, to, order: 0, face: -1, visited: false } as OutlineHalfEdge;
      const reverse = { from: to, to: from, twin: forward, order: 0, face: -1, visited: false } as OutlineHalfEdge;
      forward.twin = reverse;
      from.outgoing.push(forward); to.outgoing.push(reverse); halfEdges.push(forward, reverse);
    }
  }
  for (const vertex of nodes.values()) vertex.outgoing.sort((a, b) => Math.atan2(a.to.p[1] - vertex.p[1], a.to.p[0] - vertex.p[0]) - Math.atan2(b.to.p[1] - vertex.p[1], b.to.p[0] - vertex.p[0])).forEach((edge, order) => { edge.order = order; });
  const filled: boolean[] = [];
  for (const start of halfEdges) {
    if (start.face !== -1) continue;
    let edge = start, longest = start, longestLength = 0;
    do {
      if (edge.face !== -1 || ++work > MAX_CLIPPING_WORK) return null;
      edge.face = filled.length;
      const length = Math.hypot(edge.to.p[0] - edge.from.p[0], edge.to.p[1] - edge.from.p[1]);
      if (length > longestLength) { longest = edge; longestLength = length; }
      const outgoing = edge.to.outgoing;
      edge = outgoing[(edge.twin.order + outgoing.length - 1) % outgoing.length];
    } while (edge !== start);
    work += ring.length;
    if (work > MAX_CLIPPING_WORK) return null;
    const a = longest.from.p, b = longest.to.p, offset = Math.min(1e-5, longestLength * .001);
    const sample: Point = [(a[0] + b[0]) / 2 - (b[1] - a[1]) / longestLength * offset, (a[1] + b[1]) / 2 + (b[0] - a[0]) / longestLength * offset];
    filled.push(winding(sample, ring) !== 0);
  }
  const boundary = (edge: OutlineHalfEdge) => filled[edge.face] && !filled[edge.twin.face];
  const exteriors: Point[][] = [], holes: Point[][] = [];
  let outputVertices = 0;
  for (const start of halfEdges) {
    if (start.visited || !boundary(start)) continue;
    const output: Point[] = [];
    let edge = start;
    do {
      if (edge.visited || ++outputVertices > MAX_INK_VERTICES) return null;
      edge.visited = true; output.push([...edge.from.p]);
      const outgoing = edge.to.outgoing;
      let next: OutlineHalfEdge | undefined;
      for (let i = 1; i <= outgoing.length; i++) {
        const candidate = outgoing[(edge.twin.order + outgoing.length - i) % outgoing.length];
        if (boundary(candidate)) { next = candidate; break; }
      }
      if (!next) return null;
      edge = next;
    } while (edge !== start);
    output.push([...output[0]]);
    if (ringArea(output) <= AREA_EPSILON) continue;
    let signed = 0;
    for (let i = 1; i < output.length; i++) signed += (output[i - 1][0] - output[0][0]) * (output[i][1] - output[0][1]) - (output[i][0] - output[0][0]) * (output[i - 1][1] - output[0][1]);
    (signed > 0 ? exteriors : holes).push(output);
    if (exteriors.length > MAX_INK_POLYGONS || exteriors.length + holes.length > MAX_INK_RINGS) return null;
  }
  const polygons: InkPolygons = exteriors.map(exterior => [exterior]);
  for (const hole of holes) {
    let owner = -1, smallest = Infinity;
    for (let i = 0; i < exteriors.length; i++) {
      work += exteriors[i].length;
      if (work > MAX_CLIPPING_WORK) return null;
      if (winding(hole[0], exteriors[i]) && ringArea(exteriors[i]) < smallest) { owner = i; smallest = ringArea(exteriors[i]); }
    }
    if (owner === -1) return null;
    polygons[owner].push(hole);
  }
  return isValidInkPolygons(polygons) && polygons.length ? polygons : null;
}

export function isValidInkPolygons(value: unknown): value is InkPolygons {
  if (!Array.isArray(value) || value.length > MAX_INK_POLYGONS) return false;
  let rings = 0, vertices = 0;
  for (const polygon of value) {
    if (!Array.isArray(polygon) || !polygon.length) return false;
    for (const ring of polygon) {
      if (++rings > MAX_INK_RINGS || !Array.isArray(ring) || ring.length < 4 || (vertices += ring.length) > MAX_INK_VERTICES || !ring.every(point) || !samePoint(ring[0], ring[ring.length - 1]) || ringArea(ring) === 0) return false;
    }
  }
  return true;
}

/** Match the pinned renderer's rounded Q/T path, including its reflected controls. */
export function flattenNativeInk(points: number[][], lineWidth: number): InkPolygons | null {
  if (!Array.isArray(points) || !points.length || points.length > MAX_INK_POINTS || !Number.isFinite(lineWidth) || lineWidth < .5 || lineWidth > 64 || !points.every(p => Array.isArray(p) && (p.length === 2 || p.length === 3) && p.slice(0, 2).every(coordinate) && (p.length === 2 || Number.isFinite(p[2]) && p[2] >= 0 && p[2] <= 1))) return null;
  const outline = getSolidStrokePoints(points as Point[], lineWidth);
  if (outline.length > MAX_INK_VERTICES) return null;
  const commands = getSvgPathFromStroke(outline).match(/[MQTZ]|-?\d+(?:\.\d+)?/g);
  if (!commands || commands.length < 12 || commands[0] !== "M" || commands[3] !== "Q" || commands[8] !== "T" || commands.at(-1) !== "Z") return null;
  const ring: Point[] = [[Number(commands[1]), Number(commands[2])]];
  let current = ring[0], control: Point = [Number(commands[4]), Number(commands[5])];
  const append = (end: Point) => {
    if (!samePoint(ring[ring.length - 1], end)) ring.push(end);
    return ring.length < MAX_INK_VERTICES;
  };
  const quadratic = (start: Point, middle: Point, end: Point, depth = 0): boolean => {
    const error = Math.hypot(middle[0] - (start[0] + end[0]) / 2, middle[1] - (start[1] + end[1]) / 2) / 2;
    if (error <= INK_FLATTEN_TOLERANCE) return append(end);
    if (depth >= 20) return false;
    const left: Point = [(start[0] + middle[0]) / 2, (start[1] + middle[1]) / 2];
    const right: Point = [(middle[0] + end[0]) / 2, (middle[1] + end[1]) / 2];
    const center: Point = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
    return quadratic(start, left, center, depth + 1) && quadratic(center, right, end, depth + 1);
  };
  let end: Point = [Number(commands[6]), Number(commands[7])];
  if (!quadratic(current, control, end)) return null;
  current = end;
  for (let i = 9; i < commands.length - 1; i += 2) {
    control = [2 * current[0] - control[0], 2 * current[1] - control[1]];
    end = [Number(commands[i]), Number(commands[i + 1])];
    if (!quadratic(current, control, end)) return null;
    current = end;
  }
  if (!samePoint(ring[0], ring[ring.length - 1])) ring.push([...ring[0]]);
  return nonzeroPolygons(ring);
}

function bounds(polygons: InkPolygons): [number, number, number, number] {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const polygon of polygons) for (const ring of polygon) for (const [x, y] of ring) {
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  return [left, top, right, bottom];
}

function capsule(from: readonly number[], to: readonly number[], radius: number): InkPolygons {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  // Each cap's chord deviates from the circle by at most .05 model units.
  const count = Math.max(8, Math.ceil(Math.PI / (2 * Math.acos(Math.max(-1, 1 - INK_FLATTEN_TOLERANCE / radius)))));
  const ring: Point[] = [];
  for (const [center, start] of [[to, angle - Math.PI / 2], [from, angle + Math.PI / 2]] as const) {
    for (let i = 0; i <= count; i++) {
      const direction = start + Math.PI * i / count;
      const vertex: Point = [center[0] + radius * Math.cos(direction), center[1] + radius * Math.sin(direction)];
      if (!ring.length || !samePoint(ring[ring.length - 1], vertex)) ring.push(vertex);
    }
  }
  ring.push([...ring[0]]);
  return [[ring]];
}

function safeBoundaries(polygons: InkPolygons): boolean {
  const edges = polygons.flatMap(polygon => polygon.flatMap(ring => ring.slice(1).map((b, i) => {
    const a = ring[i];
    return { a, b, left: Math.min(a[0], b[0]), right: Math.max(a[0], b[0]), top: Math.min(a[1], b[1]), bottom: Math.max(a[1], b[1]) };
  }))).sort((a, b) => a.left - b.left);
  let active: typeof edges = [], work = 0;
  for (const edge of edges) {
    active = active.filter(other => other.right >= edge.left);
    for (const other of active) {
      if (++work > MAX_CLIPPING_WORK) return false;
      if (other.bottom < edge.top || other.top > edge.bottom) continue;
      const rx = edge.b[0] - edge.a[0], ry = edge.b[1] - edge.a[1], sx = other.b[0] - other.a[0], sy = other.b[1] - other.a[1];
      const qx = other.a[0] - edge.a[0], qy = other.a[1] - edge.a[1], denominator = rx * sy - ry * sx;
      if (denominator !== 0) {
        const t = (qx * sy - qy * sx) / denominator, u = (qx * ry - qy * rx) / denominator;
        if (t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9) return false;
      } else if (qx * ry - qy * rx === 0) {
        const length = rx * rx + ry * ry;
        if (!length) continue;
        const a = (qx * rx + qy * ry) / length, b = ((other.b[0] - edge.a[0]) * rx + (other.b[1] - edge.a[1]) * ry) / length;
        if (Math.min(1, Math.max(a, b)) - Math.max(0, Math.min(a, b)) > 1e-9) return false;
      }
    }
    active.push(edge);
  }
  return true;
}

function normalized(geometry: Geometry | null): InkPolygons | null {
  if (!geometry?.length) return [];
  const polygons = typeof geometry[0]?.[0]?.[0] === "number" ? [geometry] : geometry;
  const result: InkPolygons = [];
  if (polygons.length > MAX_INK_POLYGONS) return null;
  let vertices = 0, ringCount = 0;
  for (const polygon of polygons as InkPolygons) {
    const rings: number[][][] = [];
    for (const original of polygon) {
      if (++ringCount > MAX_INK_RINGS || (vertices += original.length) > MAX_INK_VERTICES) return null;
      const ring = original.filter((p, i) => !i || !samePoint(p, original[i - 1])).map(p => [p[0], p[1]]);
      if (ring.length && !samePoint(ring[0], ring[ring.length - 1])) ring.push([...ring[0]]);
      if (ring.length < 4 || ringArea(ring) <= AREA_EPSILON) {
        if (!rings.length) break;
        continue;
      }
      rings.push(ring);
    }
    if (rings.length) result.push(rings);
  }
  return isValidInkPolygons(result) ? result : null;
}

/** Null leaves the original untouched; [] removes it. The sweep has constant complexity. */
export function subtractInk(polygons: InkPolygons, from: readonly number[], to: readonly number[], radius: number): InkPolygons | null {
  if (!isValidInkPolygons(polygons) || !polygons.length || !point(from) || !point(to) || !Number.isFinite(radius) || radius <= 0 || radius > 128) return null;
  const [left, top, right, bottom] = bounds(polygons);
  if (Math.max(from[0], to[0]) + radius < left || Math.min(from[0], to[0]) - radius > right || Math.max(from[1], to[1]) + radius < top || Math.min(from[1], to[1]) - radius > bottom) return null;
  const clip = capsule(from, to, radius), vertices = polygons.reduce((sum, polygon) => sum + polygon.reduce((count, ring) => count + ring.length, 0), 0);
  if (vertices * clip[0][0].length > MAX_CLIPPING_WORK || !safeBoundaries(polygons)) return null;
  try {
    const result = normalized(diff(polygons as Geometry, clip as Geometry));
    if (!result || area(polygons) - area(result) <= AREA_EPSILON) return null;
    return result;
  } catch {
    return null;
  }
}
