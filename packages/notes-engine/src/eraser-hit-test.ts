import { getFontString, getLineHeight, getTextWidth, wrapText } from "@blocksuite/affine/gfx/text";

type Point = readonly number[];
type PathPoint = ArrayLike<number> & { readonly absIn?: ArrayLike<number>; readonly absOut?: ArrayLike<number> };
type Box = { x: number; y: number; w: number; h: number };

/** The native model contract used here also permits isolated geometry tests. */
export type NotesEraserHitElement = {
  readonly type: string;
  readonly x?: number; readonly y?: number; readonly w?: number; readonly h?: number;
  readonly xywh?: unknown; readonly rotate?: number; readonly opacity?: number;
  readonly shapeType?: string; readonly radius?: number; readonly filled?: boolean;
  readonly fillColor?: unknown; readonly strokeColor?: unknown; readonly stroke?: unknown;
  readonly strokeWidth?: number; readonly strokeStyle?: string;
  readonly absolutePath?: readonly PathPoint[]; readonly path?: readonly PathPoint[];
  readonly mode?: number | string; readonly frontEndpointStyle?: string; readonly rearEndpointStyle?: string;
  readonly source?: { readonly position?: readonly number[] }; readonly target?: { readonly position?: readonly number[] };
  readonly text?: unknown; readonly fontSize?: number; readonly fontFamily?: string;
  readonly fontStyle?: string; readonly fontWeight?: string; readonly color?: unknown;
  readonly textAlign?: string; readonly textDisplay?: boolean; readonly padding?: readonly number[];
  readonly textBound?: Box | null; readonly textVerticalAlign?: string;
  readonly labelXYWH?: readonly number[]; readonly labelDisplay?: boolean; readonly labelEditing?: boolean;
  readonly labelStyle?: { fontSize?: number; fontFamily?: string; fontStyle?: string; fontWeight?: string; textAlign?: string; color?: unknown };
  readonly walkthruCalloutKnee?: unknown;
};

const finitePoint = (point: ArrayLike<number> | undefined): point is ArrayLike<number> => Boolean(point && Number.isFinite(point[0]) && Number.isFinite(point[1]));
const pair = (point: ArrayLike<number>): number[] => [point[0], point[1]];
const mix = (a: Point, b: Point, t: number): number[] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function pointSegmentDistance(point: Point, a: Point, b: Point) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
}

function segmentDistance(a: Point, b: Point, c: Point, d: Point) {
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) return 0;
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d), pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
}

function inside(point: Point, polygon: Point[]) {
  let result = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[index], b = polygon[previous];
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) result = !result;
  }
  return result;
}

function filledHit(polygon: Point[], from: Point, to: Point, radius: number) {
  return inside(from, polygon) || inside(to, polygon) || polygon.some((point, index) => segmentDistance(from, to, point, polygon[(index + 1) % polygon.length]) <= radius);
}

function strokePieceHit(a: Point, b: Point, from: Point, to: Point, radius: number, width: number, round: boolean) {
  if (round) return segmentDistance(from, to, a, b) <= radius + width / 2;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!length) return false;
  const nx = -(b[1] - a[1]) / length * width / 2, ny = (b[0] - a[0]) / length * width / 2;
  return filledHit([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], from, to, radius);
}

function miterHit(previous: Point, vertex: Point, next: Point, from: Point, to: Point, radius: number, width: number) {
  const lenA = Math.hypot(vertex[0] - previous[0], vertex[1] - previous[1]), lenB = Math.hypot(next[0] - vertex[0], next[1] - vertex[1]);
  if (!lenA || !lenB) return false;
  const a = [(vertex[0] - previous[0]) / lenA, (vertex[1] - previous[1]) / lenA], b = [(next[0] - vertex[0]) / lenB, (next[1] - vertex[1]) / lenB];
  const determinant = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(determinant) < 1e-12) return false;
  for (const side of [-1, 1]) {
    const p = [vertex[0] - a[1] * width / 2 * side, vertex[1] + a[0] * width / 2 * side], q = [vertex[0] - b[1] * width / 2 * side, vertex[1] + b[0] * width / 2 * side];
    const t = ((q[0] - p[0]) * b[1] - (q[1] - p[1]) * b[0]) / determinant;
    const intersection = [p[0] + a[0] * t, p[1] + a[1] * t];
    if (Math.hypot(intersection[0] - vertex[0], intersection[1] - vertex[1]) <= width * 5 && filledHit([p, intersection, q], from, to, radius)) return true;
  }
  return false;
}

function strokeHit(points: Point[], from: Point, to: Point, radius: number, width: number, closed: boolean, dashed: boolean, round = true) {
  let offset = 0;
  for (let index = 1; index < points.length + Number(closed); index++) {
    const a = points[index - 1], b = points[index % points.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!dashed) {
      if (strokePieceHit(a, b, from, to, radius, width, round)) return true;
    } else {
      // Anchor dash intervals to path distance; a phase close to a boundary
      // must never produce a sub-ULP increment and stall a curved dash.
      for (let dash = Math.floor(offset / 24); dash * 24 < offset + length; dash++) {
        const start = Math.max(0, dash * 24 - offset), end = Math.min(length, dash * 24 + 12 - offset);
        if (end >= start && length > 0 && strokePieceHit(mix(a, b, start / length), mix(a, b, end / length), from, to, radius, width, round)) return true;
      }
    }
    offset += length;
    if (!round && (!dashed || offset % 24 > 0 && offset % 24 < 12) && (closed || index < points.length - 1) && miterHit(a, b, points[(index + 1) % points.length], from, to, radius, width)) return true;
  }
  return false;
}

function visiblePaint(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value === "object" && value) return Object.values(value).some(visiblePaint);
  if (typeof value !== "string") return false;
  const paint = value.trim().toLowerCase();
  return paint !== "" && paint !== "none" && paint !== "transparent" && !/^#[\da-f]{6}00$|^#[\da-f]{3}0$/.test(paint)
    && !/^(?:rgba|hsla)\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(paint) && !/\/\s*0(?:\.0+)?%?\s*\)$/.test(paint);
}

function modelBox(element: NotesEraserHitElement): Box | null {
  let values: unknown = [element.x, element.y, element.w, element.h];
  if (![element.x, element.y, element.w, element.h].every(Number.isFinite)) {
    try { values = typeof element.xywh === "string" ? JSON.parse(element.xywh) : element.xywh; } catch { return null; }
  }
  if (!Array.isArray(values) || values.length < 4 || !values.slice(0, 4).every(Number.isFinite)) return null;
  return { x: values[0]!, y: values[1]!, w: Math.max(0, values[2]!), h: Math.max(0, values[3]!) };
}

function unrotate(point: Point, box: Box, angle = 0): number[] {
  const radians = -angle * Math.PI / 180, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const dx = point[0] - cx, dy = point[1] - cy;
  return [cx + dx * Math.cos(radians) - dy * Math.sin(radians), cy + dx * Math.sin(radians) + dy * Math.cos(radians)];
}

// Curves are flattened by geometric error, independent of pointer speed or zoom.
const CURVE_TOLERANCE = 0.025;
function arc(cx: number, cy: number, rx: number, ry: number, start: number, end: number): number[][] {
  const step = Math.max(0.0001, 2 * Math.acos(Math.max(-1, 1 - CURVE_TOLERANCE / Math.max(rx, ry, CURVE_TOLERANCE))));
  const count = Math.max(1, Math.ceil((end - start) / step));
  return Array.from({ length: count + 1 }, (_, index) => { const angle = start + (end - start) * index / count; return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]; });
}

function shapePath(element: NotesEraserHitElement, box: Box, width: number): number[][] {
  const inset = width / 2, x = box.x + inset, y = box.y + inset, w = Math.max(0, box.w - width), h = Math.max(0, box.h - width);
  switch (element.shapeType) {
    case "ellipse": return arc(x + w / 2, y + h / 2, w / 2, h / 2, 0, Math.PI * 2).slice(0, -1);
    case "diamond": return [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]];
    case "triangle": return [[x + w / 2, y], [x + w, y + h], [x, y + h]];
    default: {
      const value = Math.max(0, element.radius || 0), r = Math.min(w / 2, h / 2, value < 1 ? Math.min(w, h) * value : value);
      if (!r) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
      return [
        [x + r, y],
        ...arc(x + w - r, y + r, r, r, Math.PI * 1.5, Math.PI * 2),
        ...arc(x + w - r, y + h - r, r, r, 0, Math.PI / 2),
        ...arc(x + r, y + h - r, r, r, Math.PI / 2, Math.PI),
        ...arc(x + r, y + r, r, r, Math.PI, Math.PI * 1.5),
      ].slice(0, -1);
    }
  }
}

function textHit(element: NotesEraserHitElement, box: Box, from: Point, to: Point, radius: number, shape = false) {
  const text = element.text == null ? "" : String(element.text);
  if (!text.trim() || !visiblePaint(element.color) || element.textDisplay === false) return false;
  const fontSize = Math.max(1, element.fontSize || 16), fontFamily = element.fontFamily || "Inter", fontWeight = element.fontWeight || "400";
  const font = getFontString({ fontSize, fontFamily, fontWeight, fontStyle: element.fontStyle || "normal" });
  const lineHeight = getLineHeight(fontFamily, fontSize, fontWeight), padding = shape ? element.padding?.[1] ?? 20 : 0;
  const lines = wrapText(text, font, Math.max(1, box.w - padding * 2)).split("\n");
  const bound = shape ? element.textBound : null;
  const textTop = bound?.y ?? (shape ? box.y + (element.textVerticalAlign === "top" ? element.padding?.[0] ?? 10 : element.textVerticalAlign === "bottom" ? box.h - lines.length * lineHeight - (element.padding?.[0] ?? 10) : (box.h - lines.length * lineHeight) / 2) : box.y);
  return lines.some((line, index) => {
    if (!line.trim()) return false;
    const width = Math.min(box.w - padding * 2, getTextWidth(line, font)), align = element.textAlign || "center";
    const left = box.x + (align === "right" ? box.w - padding - width : align === "center" ? (box.w - width) / 2 : padding);
    const top = textTop + index * lineHeight;
    return filledHit([[left, top], [left + width, top], [left + width, top + lineHeight], [left, top + lineHeight]], from, to, radius);
  });
}

function flattenCubic(a: Point, b: Point, c: Point, d: Point, result: number[][], depth = 0) {
  if (depth >= 22 || Math.max(pointSegmentDistance(b, a, d), pointSegmentDistance(c, a, d)) <= CURVE_TOLERANCE) { result.push([...d]); return; }
  const ab = mix(a, b, .5), bc = mix(b, c, .5), cd = mix(c, d, .5), abc = mix(ab, bc, .5), bcd = mix(bc, cd, .5), middle = mix(abc, bcd, .5);
  flattenCubic(a, ab, abc, middle, result, depth + 1); flattenCubic(middle, bcd, cd, d, result, depth + 1);
}

function connectorPath(element: NotesEraserHitElement) {
  const absolute = element.absolutePath?.length ? element.absolutePath : null;
  const raw = absolute || element.path || [], offset = absolute ? [0, 0] : [element.x || 0, element.y || 0];
  const convert = (point: ArrayLike<number>) => [point[0] + offset[0], point[1] + offset[1]];
  const result: number[][] = [];
  for (let index = 0; index < raw.length; index++) {
    const point = raw[index];
    if (!finitePoint(point)) return [];
    if (!index) result.push(convert(point));
    else if ((element.mode === 2 || element.mode === "Curve") && finitePoint(raw[index - 1].absOut) && finitePoint(point.absIn)) flattenCubic(convert(raw[index - 1]), convert(raw[index - 1].absOut!), convert(point.absIn!), convert(point), result);
    else result.push(convert(point));
  }
  if (!result.length && finitePoint(element.source?.position) && finitePoint(element.target?.position)) return [pair(element.source!.position!), pair(element.target!.position!)];
  return result;
}

function endpointHit(element: NotesEraserHitElement, path: number[][], from: Point, to: Point, radius: number, width: number, front: boolean) {
  const style = front ? element.frontEndpointStyle : element.rearEndpointStyle;
  if (!style || style === "None" || path.length < 2) return false;
  const tip = front ? path[0] : path[path.length - 1], neighbour = front ? path[1] : path[path.length - 2];
  const angle = Math.atan2(neighbour[1] - tip[1], neighbour[0] - tip[0]);
  const point = (length: number, turn = 0) => [tip[0] + Math.cos(angle + turn) * length, tip[1] + Math.sin(angle + turn) * length];
  if (style === "Circle") return pointSegmentDistance(point(2.5 * width), from, to) <= radius + 3 * width;
  const callout = Array.isArray(element.walkthruCalloutKnee), triangle = style === "Triangle", size = callout ? Math.max(8, width * 3) : style === "Diamond" ? width * 5 : width * 7.5;
  const halfAngle = triangle || callout ? Math.PI / 6 : Math.PI / 4;
  const polygon = [point(size, halfAngle), tip, point(size, -halfAngle)];
  if (style === "Diamond") polygon.push(point(size * Math.SQRT2));
  return style !== "Arrow" && filledHit(polygon, from, to, radius) || strokeHit(polygon, from, to, radius, width, style !== "Arrow", false);
}

/**
 * Touch painted native geometry with an entire swept circular eraser segment.
 * Native includesPoint also targets hollow centers and connector selection
 * padding, which are deliberately absent from eraser geometry.
 */
export function sweptNotesElementHit(element: NotesEraserHitElement, from: Point, to: Point, radius: number): boolean {
  if (!finitePoint(from) || !finitePoint(to) || !Number.isFinite(radius) || radius < 0 || element.opacity === 0) return false;
  if (element.type === "connector") {
    const path = connectorPath(element), width = Math.max(0, element.strokeWidth || 0);
    if (width > 0 && element.strokeStyle !== "none" && visiblePaint(element.stroke) && (strokeHit(path, from, to, radius, width, false, element.strokeStyle === "dash") || endpointHit(element, path, from, to, radius, width, false) || endpointHit(element, path, from, to, radius, width, true))) return true;
    const label = element.labelXYWH;
    return Boolean(label && element.labelDisplay !== false && !element.labelEditing && textHit({ type: "text", text: element.text, ...element.labelStyle }, { x: label[0], y: label[1], w: label[2], h: label[3] }, from, to, radius));
  }
  if (element.type !== "shape" && element.type !== "text") return false;
  const box = modelBox(element);
  if (!box) return false;
  const a = unrotate(from, box, element.rotate), b = unrotate(to, box, element.rotate);
  if (Math.max(a[0], b[0]) + radius < box.x || Math.min(a[0], b[0]) - radius > box.x + box.w || Math.max(a[1], b[1]) + radius < box.y || Math.min(a[1], b[1]) - radius > box.y + box.h) return false;
  if (element.type === "text") return textHit(element, box, a, b, radius);
  const width = Math.max(0, element.strokeWidth || 0), path = shapePath(element, box, width);
  return Boolean(element.filled && visiblePaint(element.fillColor) && filledHit(path, a, b, radius))
    || Boolean(width > 0 && element.strokeStyle !== "none" && visiblePaint(element.strokeColor) && strokeHit(path, a, b, radius, width, true, element.strokeStyle === "dash", false))
    || textHit(element, box, a, b, radius, true);
}
