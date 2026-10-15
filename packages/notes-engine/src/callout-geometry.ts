import { NOTES_COORDINATE_LIMIT, type NotesCanvasBounds, type NotesCanvasOrigin } from "./canvas-session";

export type NotesCalloutPoint = [number, number];
export type NotesCalloutGeometry = { box: NotesCanvasBounds; knee: NotesCalloutPoint; tip: NotesCalloutPoint };
export type NotesCalloutHandle = "tip" | "knee" | "top-left" | "top" | "top-right" | "right" | "bottom-right" | "bottom" | "bottom-left" | "left";
export const NOTES_CALLOUT_HANDLES: readonly NotesCalloutHandle[] = ["top-left", "top", "top-right", "right", "bottom-right", "bottom", "bottom-left", "left", "knee", "tip"];

export function notesCalloutEdge(box: NotesCanvasBounds, point: NotesCalloutPoint): NotesCalloutPoint {
  const [x, y, w, h] = box;
  const px = Math.max(x, Math.min(x + w, point[0])), py = Math.max(y, Math.min(y + h, point[1]));
  if (point[0] < x || point[0] > x + w || point[1] < y || point[1] > y + h) return [px, py];
  const candidates: NotesCalloutPoint[] = [[x, py], [x + w, py], [px, y], [px, y + h]];
  return candidates.reduce((best, candidate) => Math.hypot(candidate[0] - point[0], candidate[1] - point[1]) < Math.hypot(best[0] - point[0], best[1] - point[1]) ? candidate : best);
}

function distanceToBox(box: NotesCanvasBounds, point: NotesCalloutPoint) {
  return Math.hypot(Math.max(box[0] - point[0], 0, point[0] - box[0] - box[2]), Math.max(box[1] - point[1], 0, point[1] - box[1] - box[3]));
}

/** The open box interior must not cut the knee-to-tip segment. */
function crossesBox(box: NotesCanvasBounds, start: NotesCalloutPoint, end: NotesCalloutPoint) {
  let low = 0, high = 1;
  for (const axis of [0, 1] as const) {
    const delta = end[axis] - start[axis], minimum = box[axis] + 1e-7, maximum = box[axis] + box[axis + 2] - 1e-7;
    if (Math.abs(delta) < 1e-10) { if (start[axis] <= minimum || start[axis] >= maximum) return false; continue; }
    const a = (minimum - start[axis]) / delta, b = (maximum - start[axis]) / delta;
    low = Math.max(low, Math.min(a, b)); high = Math.min(high, Math.max(a, b));
    if (low >= high) return false;
  }
  return high > 0 && low < 1;
}

export function notesCalloutValid(geometry: NotesCalloutGeometry, origin: NotesCanvasOrigin = [0, 0], radius = 5.5): boolean {
  const { box, knee, tip } = geometry, [x, y, w, h] = box;
  if (![...box, ...knee, ...tip].every(Number.isFinite) || w < 20 || h < 20 || x < origin[0] || y < origin[1] || x + w > NOTES_COORDINATE_LIMIT || y + h > NOTES_COORDINATE_LIMIT) return false;
  const corners: NotesCalloutPoint[] = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];
  for (const point of [knee, tip]) {
    if (point[0] < origin[0] || point[1] < origin[1] || point.some(value => value > NOTES_COORDINATE_LIMIT) || distanceToBox(box, point) < radius - 1e-7 || corners.some(corner => Math.hypot(point[0] - corner[0], point[1] - corner[1]) < radius * 2 - 1e-7)) return false;
  }
  return Math.hypot(knee[0] - tip[0], knee[1] - tip[1]) >= radius * 2 - 1e-7 && !crossesBox(box, knee, tip);
}

/** Prefer the pointer's top-left box; move it out of the fixed tip's exclusion zone. */
export function notesCalloutCreation(tip: NotesCalloutPoint, point: NotesCalloutPoint, origin: NotesCanvasOrigin = [0, 0], radius = 5.5): NotesCalloutGeometry | null {
  if (![...tip, ...point].every(Number.isFinite)) return null;
  const width = 120, height = 32, clearance = 40 + radius * 2 + 10;
  const bounded = (x: number, y: number): NotesCanvasBounds => [Math.max(origin[0], Math.min(NOTES_COORDINATE_LIMIT - width, x)), Math.max(origin[1], Math.min(NOTES_COORDINATE_LIMIT - height, y)), width, height];
  const boxes = [bounded(...point), bounded(tip[0] + clearance, point[1]), bounded(tip[0] - width - clearance, point[1]), bounded(point[0], tip[1] + clearance), bounded(point[0], tip[1] - height - clearance)];
  const candidates = boxes.map(box => {
    const dx = box[0] + box[2] / 2 - tip[0], dy = box[1] + box[3] / 2 - tip[1], length = Math.hypot(dx, dy) || 1;
    return { box, tip: [...tip] as NotesCalloutPoint, knee: [tip[0] + dx / length * 40, tip[1] + dy / length * 40] as NotesCalloutPoint };
  }).filter(value => notesCalloutValid(value, origin, radius));
  return candidates.sort((a, b) => Math.hypot(a.box[0] - point[0], a.box[1] - point[1]) - Math.hypot(b.box[0] - point[0], b.box[1] - point[1]))[0] ?? null;
}

export function notesCalloutDrag(original: NotesCalloutGeometry, handle: NotesCalloutHandle | "box" | "whole", dx: number, dy: number): NotesCalloutGeometry {
  const box = [...original.box] as NotesCanvasBounds, knee = [...original.knee] as NotesCalloutPoint, tip = [...original.tip] as NotesCalloutPoint;
  if (handle === "whole") { box[0] += dx; box[1] += dy; knee[0] += dx; knee[1] += dy; tip[0] += dx; tip[1] += dy; }
  else if (handle === "box") { box[0] += dx; box[1] += dy; }
  else if (handle === "knee" || handle === "tip") { const point = handle === "knee" ? knee : tip; point[0] += dx; point[1] += dy; }
  else {
    let left = box[0], right = box[0] + box[2], top = box[1], bottom = box[1] + box[3];
    if (handle.includes("left")) left += dx; if (handle.includes("right")) right += dx;
    if (handle.includes("top")) top += dy; if (handle.includes("bottom")) bottom += dy;
    if (Math.abs(right - left) < 20) { if (handle.includes("left")) left = right + (left > right ? 20 : -20); else right = left + (right < left ? -20 : 20); }
    if (Math.abs(bottom - top) < 20) { if (handle.includes("top")) top = bottom + (top > bottom ? 20 : -20); else bottom = top + (bottom < top ? -20 : 20); }
    box.splice(0, 4, Math.min(left, right), Math.min(top, bottom), Math.abs(right - left), Math.abs(bottom - top));
  }
  return { box, knee, tip };
}

/** Text grows toward the side away from the fixed knee, with sheet bounds taking priority. */
export function notesCalloutTextGrowth(original: NotesCalloutGeometry, height: number, origin: NotesCanvasOrigin = [0, 0]): NotesCalloutGeometry {
  const box = [...original.box] as NotesCanvasBounds;
  box[3] = Math.max(box[3], Math.min(NOTES_COORDINATE_LIMIT - origin[1], height));
  if (original.knee[1] >= original.box[1] + original.box[3]) box[1] = Math.max(origin[1], original.box[1] + original.box[3] - box[3]);
  box[3] = Math.min(box[3], NOTES_COORDINATE_LIMIT - box[1]);
  let result = { ...original, box };
  if (!notesCalloutValid(result, origin)) {
    const creation = notesCalloutCreation(original.tip, [box[0], box[1]], origin);
    if (creation) {
      const alternatives: NotesCanvasBounds[] = [[original.knee[0] + 12, box[1], box[2], box[3]], [box[0], original.knee[1] + 12, box[2], box[3]], [box[0], original.knee[1] - box[3] - 12, box[2], box[3]], [original.knee[0] - box[2] - 12, box[1], box[2], box[3]]];
      const valid = alternatives.map(candidate => ({ ...original, box: candidate })).filter(candidate => notesCalloutValid(candidate, origin)).sort((a, b) => Math.hypot(a.box[0] - box[0], a.box[1] - box[1]) - Math.hypot(b.box[0] - box[0], b.box[1] - box[1]));
      result = valid[0] ?? result;
    }
  }
  return notesCalloutValid(result, origin) ? result : original;
}
