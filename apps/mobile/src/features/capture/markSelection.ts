import { fillable } from "./toolPaint";
import { isValidAnnotationMeasure } from "../../../../web/src/lib/measure/measure-scale";
import { validVertices } from "./vertexPath";
import { markHitTest, type MarkPoint, type MarkStroke, type PlanMark } from "./marks";
import { markLines } from "./markLines";
import { TEXT_STYLE_KEYS, textStyleOf, validTextStyle } from "./textStyle";

function onSheet(p: MarkPoint) {
  return p && Number.isFinite(p.xPct) && Number.isFinite(p.yPct) &&
    p.xPct >= 0 && p.xPct <= 1 && p.yPct >= 0 && p.yPct <= 1;
}

export function pickPlanMark(marks: PlanMark[], point: MarkPoint, width: number, height: number, zoom: number) {
  if (!onSheet(point) || ![width, height, zoom].every(n => Number.isFinite(n) && n > 0)) return null;
  const hit = markHitTest([point], width, height, zoom, "select");
  // PlanMarks paints later marks above earlier ones at the same stack order.
  let found: PlanMark | null = null;
  for (const mark of marks) {
    const { stroke } = mark;
    if (mark.deleted_at || !stroke?.points?.length || (stroke.stackOrder ?? 0) < (found?.stroke.stackOrder ?? -Infinity)) continue;
    if (hit(stroke)) found = mark;
  }
  return found;
}

const record = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
const only = (value: object, keys: string[]) => record(value) && Object.keys(value).every(k => keys.includes(k));
const style = (v?: string) => v === undefined || ["solid", "dashed", "dotted", "longDash", "dashDot"].includes(v);
const ending = (v?: string) => v === undefined || ["none", "solidTriangle", "openTriangle", "openCircle", "vShape",
  "rOpenArrow", "rClosedArrow", "horizontalLine", "diamond", "square", "slash"].includes(v);
const color = (v: string) => typeof v === "string" && /^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(v);
const validPoint = (p: MarkPoint) => onSheet(p) && only(p, ["xPct", "yPct"]);

// A web mark can carry linked data (groups, layers, measurements or text
// highlights) or geometry the native editor cannot safely copy or restore.
export function editablePlanMark(mark: PlanMark) {
  const s = mark.stroke;
  if (mark.deleted_at || !Number.isInteger(mark.version) || mark.version < 1 || mark.version >= 2147483646 ||
      (mark.kind !== undefined && mark.kind !== "pen" && mark.kind !== "highlighter") ||
      !s || s.locked || (!style(s.lineStyle) && !(s.lineStyle === "cloud" && s.shape?.kind === "rect")) || !only(s, ["points", "geometry", "color", "widthPx", "opacity",
        "rotationDeg", "stackOrder", "locked", "lineStyle", "shape", "text", "measure"]) ||
      !Number.isFinite(s.widthPx) || !(s.widthPx > 0 && s.widthPx <= 200) ||
      !Number.isFinite(s.opacity) || !(s.opacity >= 0 && s.opacity <= 1) || !color(s.color)) return false;
  if (s.measure !== undefined && (!isValidAnnotationMeasure(s.measure, s.shape?.kind) ||
      !s.geometry || s.text || (s.shape && "midpoint" in s.shape && s.shape.midpoint))) return false;
  const geometry = s.geometry;
  if (geometry && (geometry.type !== "centerline" || !only(geometry, ["type", "segments"]))) return false;
  const paths = geometry ? geometry.segments : [s.points];
  if (!Array.isArray(paths) || !paths.length || paths.length > 64 ||
      !paths.every(path => Array.isArray(path) && path.length && path.every(validPoint)) ||
      paths.reduce((count, path) => count + path.length, 0) > 10000) return false;
  const first = paths[0]!;
  if (!Array.isArray(s.points) || s.points.length !== first.length || !s.points.every((p, i) =>
      validPoint(p) && p.xPct === first[i]!.xPct && p.yPct === first[i]!.yPct)) return false;
  if (s.text) {
    const { kind, format } = s.text;
    if (s.shape || !["text", "callout"].includes(kind) || !only(s.text, ["kind", "value", "fontSizePx", "format"]) ||
        first.length !== 5 || typeof s.text.value !== "string" || !s.text.value.trim() || s.text.value.length > 4000 ||
        !(s.text.fontSizePx >= 6 && s.text.fontSizePx <= 200) ||
        (format && (!only(format, ["borderColor", "borderOpacity", "borderWidth", "fillColor", "fillOpacity", "lineStyle", ...TEXT_STYLE_KEYS]) ||
          !style(format.lineStyle) || !validTextStyle(textStyleOf(format) ?? {})))) return false;
  }
  const shape = s.shape;
  if (!shape) return true;
  if (shape.kind === "line" || shape.kind === "arrow" || shape.kind === "polyline") {
    return only(shape, ["kind", "midpoint", "arrowheadStyle", "startArrowheadStyle"]) &&
      (!shape.midpoint || (shape.kind !== "polyline" && validPoint(shape.midpoint))) &&
      ending(shape.arrowheadStyle) && ending(shape.startArrowheadStyle);
  }
  return ["rect", "ellipse", "polygon"].includes(shape.kind) && only(shape, ["kind", "fillColor", "fillOpacity"]);
}

// Supabase JSON and local SQLite can return identical stroke data with
// different key order. Compare field values before replaying local history.
function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameData(v, b[i]));
  if (Array.isArray(b)) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  return Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every(k => Object.prototype.hasOwnProperty.call(right, k) && sameData(left[k], right[k]));
}

export function sameStroke(a: MarkStroke, b: MarkStroke) {
  return sameData(a, b);
}

const validOpacity = (v?: number) => v === undefined || (Number.isFinite(v) && v >= 0 && v <= 1);

// Only update the subset of the saved-annotation format this editor
// understands. In particular never flatten imported paths or linked marks.
export function updatablePlanMark(mark: PlanMark) {
  if (!editablePlanMark(mark)) return false;
  const { points, geometry, shape, text, rotationDeg, stackOrder, locked } = mark.stroke;
  if ((geometry !== undefined && !record(geometry)) || (shape !== undefined && !record(shape)) ||
      (text !== undefined && !record(text)) || (locked !== undefined && locked !== false) ||
      (rotationDeg !== undefined && (!Number.isFinite(rotationDeg) || rotationDeg < 0 || rotationDeg >= 360)) ||
      (stackOrder !== undefined && (!Number.isFinite(stackOrder) || Math.abs(stackOrder) > 1e9))) return false;
  const paths = geometry?.segments ?? [points];
  const first = points[0]!, last = points[points.length - 1]!;
  const closed = first.xPct === last.xPct && first.yPct === last.yPct;
  if (text) {
    const f = text.format;
    // A plain text box carries only its words' look (the web's style keys); the phone draws no frame for it.
    if (text.kind === "text") return (!f || (record(f) && only(f, [...TEXT_STYLE_KEYS]))) &&
      paths.length === 1 && Number.isFinite(text.fontSizePx) && closed;
    return text.kind === "callout" && Number.isFinite(text.fontSizePx) && closed &&
      (paths.length === 1 || (paths.length === 2 && paths[1]!.length === 3)) &&
      (f === undefined || (record(f) &&
        (f.borderColor === undefined || color(f.borderColor)) &&
        (f.fillColor === undefined || f.fillColor === "transparent" || color(f.fillColor)) &&
        validOpacity(f.borderOpacity) && validOpacity(f.fillOpacity) &&
        (f.borderWidth === undefined || (Number.isFinite(f.borderWidth) && f.borderWidth >= 1 && f.borderWidth <= 200))));
  }
  if (paths.length !== 1) return false;
  if (!shape) return points.length >= 2;
  if (shape.kind === "line" || shape.kind === "arrow") {
    return points.length === 2 && !closed && (shape.midpoint === undefined || validPoint(shape.midpoint)) &&
      (shape.kind !== "arrow" || shape.arrowheadStyle !== undefined);
  }
  if (shape.kind === "polyline") return !!geometry && validVertices("polyline", points);
  if (shape.kind === "polygon" && (!geometry || !validVertices("polygon", points))) return false;
  if (shape.kind !== "rect" && shape.kind !== "ellipse" && shape.kind !== "polygon") return false;
  if (!closed || !validOpacity(shape.fillOpacity) || (shape.fillColor !== undefined && shape.fillColor !== "none" &&
      (typeof shape.fillColor !== "string" || !/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(shape.fillColor)))) return false;
  const count = new Set(points.map(p => p.xPct + ":" + p.yPct)).size;
  return shape.kind === "rect" ? points.length === 5 && count === 4 : points.length >= 4 && count >= 3;
}

function fixedFields(stroke: MarkStroke) {
  const { shape, text, geometry, points, rotationDeg: _angle, color: _color, lineStyle, widthPx, opacity, ...rest } = stroke;
  const { borderWidth: _width, borderOpacity: _opacity, lineStyle: _borderStyle, ...frame } = text?.format ?? {};
  return {
    ...rest,
    // Positions may move, but vertices and any leader must survive edits.
    paths: (geometry?.segments ?? [points]).map(segment => segment.length),
    shape: !shape || stroke.measure ? shape : fillable(shape) ? { kind: shape.kind } :
      { kind: shape.kind, midpoint: Boolean(shape.midpoint) },
    text: text && { kind: text.kind, frame, widthPx, opacity, lineStyle },
  };
}

function coversCalloutTip(stroke: MarkStroke) {
  const tip = stroke.geometry?.segments[1]?.[0];
  if (!tip || stroke.text?.kind !== "callout" || stroke.rotationDeg || stroke.points.length !== 5) return false;
  const [a, b, c] = stroke.points;
  if (a!.yPct !== b!.yPct || b!.xPct !== c!.xPct) return false;
  return tip.xPct >= Math.min(a!.xPct, c!.xPct) && tip.xPct <= Math.max(a!.xPct, c!.xPct) &&
    tip.yPct >= Math.min(a!.yPct, c!.yPct) && tip.yPct <= Math.max(a!.yPct, c!.yPct);
}

export function updatedPlanMark(mark: PlanMark, stroke: MarkStroke): PlanMark {
  if (!updatablePlanMark(mark) || !updatablePlanMark({ ...mark, stroke }) ||
      !sameData(fixedFields(mark.stroke), fixedFields(stroke)) ||
      // Reject metadata-only rotations. Text keeps its original orientation.
      ((mark.stroke.rotationDeg ?? 0) !== (stroke.rotationDeg ?? 0) &&
        (stroke.text || sameData(mark.stroke.points, stroke.points))) ||
      (coversCalloutTip(stroke) && !coversCalloutTip(mark.stroke))) {
    throw new Error("This mark can’t be changed here. Check its style and position or edit it on the web.");
  }
  return { ...mark, version: mark.version + 1, stroke };
}

// Try the same 2% offset as web, then the opposite direction at a page
// edge. Use one translation for every segment, including the leader and tip.
function offset(low: number, high: number, distance: number) {
  low = Math.max(0, low);
  const room = Math.max(0, 1 - high);
  return room >= distance || room >= low ? Math.min(room, distance) : -Math.min(low, distance);
}

export function duplicateStroke(stroke: MarkStroke, visible: PlanMark[] = []): MarkStroke {
  return duplicateStrokes([stroke], visible)[0]!;
}

// Keep the same offset for every member, even at a page edge. Use the
// original paint order so overlapping copies retain their relative order.
export function duplicateStrokes(strokes: MarkStroke[], visible: PlanMark[]): MarkStroke[] {
  let left = 1, top = 1, right = 0, bottom = 0, margin = 0;
  function include(p: MarkPoint) {
    left = Math.min(left, p.xPct);
    top = Math.min(top, p.yPct);
    right = Math.max(right, p.xPct);
    bottom = Math.max(bottom, p.yPct);
  }
  for (const stroke of strokes) {
    for (const path of stroke.geometry?.segments ?? [stroke.points]) path.forEach(include);
    if (stroke.shape && "midpoint" in stroke.shape && stroke.shape.midpoint) {
      // Re-sampling a translated Bézier can otherwise yield 1 + epsilon,
      // making the entire copy unselectable on the web.
      margin = 1e-9;
      include(stroke.shape.midpoint);
      markLines(stroke, 1, 1).paths[0]?.forEach(include);
    }
  }
  const anchor = (stroke: MarkStroke, dx: number, dy: number) => {
    const p = stroke.points[0]!;
    return stroke.points.length + ":" + (p.xPct + dx).toFixed(6) + ":" + (p.yPct + dy).toFixed(6);
  };
  const occupied = new Set(visible.filter(mark => mark.stroke.points.length).map(mark => anchor(mark.stroke, 0, 0)));
  let dx = 0, dy = 0;
  for (let step = 1; step <= 50; step++) {
    const x = offset(left - margin, right + margin, step * 0.02);
    const y = offset(top - margin, bottom + margin, step * 0.02);
    if (!x && !y) break;
    if (strokes.some(stroke => occupied.has(anchor(stroke, x, y)))) continue;
    dx = x;
    dy = y;
    break;
  }
  if (!dx && !dy) throw new Error("No room to place a copy on this page.");
  const move = (p: MarkPoint) => ({ xPct: p.xPct + dx, yPct: p.yPct + dy });
  return strokes.map(stroke => {
    const shape = stroke.shape;
    const mid = shape && "midpoint" in shape ? shape.midpoint : undefined;
    const segments = (stroke.geometry?.segments ?? [stroke.points]).map(path => path.map(move));
    return {
      ...stroke, points: segments[0]!, geometry: { type: "centerline", segments },
      ...(shape && { shape: { ...shape, ...(mid && { midpoint: move(mid) }) } }),
      ...(stroke.text && { text: { ...stroke.text, ...(stroke.text.format && { format: { ...stroke.text.format } }) } }),
    };
  });
}
