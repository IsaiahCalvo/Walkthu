import { validVertices } from "./vertexPath";
import { markLines } from "./markLines";
import { turnPoint, unturnTravel } from "@/lib/planLayout";
import { markPoint, markTextLayout, type MarkPoint, type MarkStroke } from "./marks";

export type Grip = `vertex:${number}` | "move" | "tip" | "bend" | "tl" | "tr" | "bl" | "br" | "t" | "b" | "l" | "r";
export type MarkView = { width: number; height: number; rotation: number };
type Bounds = { left: number; right: number; top: number; bottom: number };
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

function extent(points: MarkPoint[]) {
  const box: Bounds = { left: 1, right: 0, top: 1, bottom: 0 };
  for (const p of points) {
    box.left = Math.min(box.left, p.xPct);
    box.right = Math.max(box.right, p.xPct);
    box.top = Math.min(box.top, p.yPct);
    box.bottom = Math.max(box.bottom, p.yPct);
  }
  return box;
}

// Use the fitted box on the phone. Its height can exceed the original
// five-point ring, especially on a narrow sheet with wrapped text.
function pathsOf(stroke: MarkStroke, view: MarkView) {
  if (stroke.text && !stroke.rotationDeg) {
    const fit = markTextLayout(stroke, view.width, view.height);
    if (fit && !fit.angle && fit.frame.length === stroke.points.length && fit.leaders.length + 1 === stroke.geometry?.segments.length && (stroke.text.kind !== "callout" || fit.leaders.length)) {
      return [fit.frame, ...fit.leaders];
    }
  }
  return markLines(stroke, view.width, view.height).paths;
}

export function adjustmentGrips(stroke: MarkStroke, view: MarkView) {
  const paths = pathsOf(stroke, view);
  const box = extent(stroke.text ? paths[0]! : paths.flat());
  const { left, right, top, bottom } = box;
  const x = (left + right) / 2, y = (top + bottom) / 2;
  const entries: [Grip, MarkPoint][] = [];
  const leader = stroke.text?.kind === "callout" && paths[1];
  if (leader && leader.length === 3) entries.push(["tip", leader[0]!], ["bend", leader[1]!]);
  const kind = stroke.shape?.kind;
  if (kind === "polygon" || kind === "polyline") {
    const count = stroke.points.length - (kind === "polygon" ? 1 : 0);
    for (let i = 0; i < count; i++) entries.push([`vertex:${i}`, stroke.points[i]!]);
  } else if (!stroke.rotationDeg && right > left && bottom > top) {
    entries.push(["tl", markPoint(left, top)], ["tr", markPoint(right, top)],
      ["bl", markPoint(left, bottom)], ["br", markPoint(right, bottom)],
      ["t", markPoint(x, top)], ["b", markPoint(x, bottom)],
      ["l", markPoint(left, y)], ["r", markPoint(right, y)]);
  }
  const anchors = entries.map(([id, p]) => ({ id, ...turnPoint(p.xPct, p.yPct, view.rotation) }));
  const center = turnPoint(x, y, view.rotation);
  const height = view.rotation % 180 ? right - left : bottom - top;
  anchors.push({ id: "move", x: center.x, y: center.y + height / 2 });
  return anchors;
}

export function dragMark(stroke: MarkStroke, grip: Grip, screenX: number, screenY: number, scale: number, view: MarkView): MarkStroke {
  if (![screenX, screenY, scale, view.width, view.height].every(Number.isFinite) ||
    Math.min(view.width, view.height, scale) <= 0 || (!screenX && !screenY) || stroke.locked) return stroke;
  const travel = unturnTravel(screenX, screenY, view.rotation);
  const dx = travel.dx / (scale * view.width), dy = travel.dy / (scale * view.height);
  // Never write the phone's wrapped text layout into the document.
  // Map drag deltas to the original points, including the untouched axis.
  const paths = stroke.geometry?.segments ?? [stroke.points];
  if (grip.startsWith("vertex:")) {
    const kind = stroke.shape?.kind;
    if ((kind !== "polygon" && kind !== "polyline") || paths.length !== 1) return stroke;
    const index = Number(grip.slice(7));
    const point = stroke.points[index];
    const count = stroke.points.length - (kind === "polygon" ? 1 : 0);
    if (!point || index >= count) return stroke;
    const moved = markPoint(point.xPct + dx, point.yPct + dy);
    const points = stroke.points.slice();
    points[index] = moved;
    if (kind === "polygon" && !index) points[count] = moved;
    if (!validVertices(kind, points)) return stroke;
    return { ...stroke, points, geometry: { type: "centerline", segments: [points] } };
  }
  const display = pathsOf(stroke, view);
  const shape = stroke.shape;
  const mid = shape && "midpoint" in shape ? shape.midpoint : undefined;
  const all = display.flat();
  const box = extent(stroke.text ? paths[0]! : all);
  let map: (p: MarkPoint) => MarkPoint;
  let segments: MarkPoint[][];
  if (grip === "tip" || grip === "bend") {
    const leader = paths[1];
    if (stroke.text?.kind !== "callout" || leader?.length !== 3) return stroke;
    const index = grip === "tip" ? 0 : 1;
    const visible = display[1];
    const p = visible?.[index] ?? leader[index]!;
    const next = markPoint(p.xPct + dx, p.yPct + dy);
    const painted = extent(display[0]!);
    if ([box, painted].some(b => next.xPct >= b.left && next.xPct <= b.right &&
      next.yPct >= b.top && next.yPct <= b.bottom)) return stroke;
    const changed = leader.slice();
    changed[index] = next;
    if (grip === "bend" && visible?.length === 3 && (p.xPct !== leader[1]!.xPct || p.yPct !== leader[1]!.yPct)) {
      // The renderer rerouted an obscured knee. Keep its new attachment,
      // mapped from the fitted phone frame back to the stored frame.
      const end = visible[2]!;
      const project = (v: number, a: number, b: number, start: number, stop: number) =>
        b > a ? start + clamp((v - a) / (b - a), 0, 1) * (stop - start) : start;
      changed[2] = markPoint(project(end.xPct, painted.left, painted.right, box.left, box.right),
        project(end.yPct, painted.top, painted.bottom, box.top, box.bottom));
    }
    segments = paths.map((path, i) => i === 1 ? changed : path);
  } else {
    const margin = mid ? 1e-9 : 0;
    if (grip === "move") {
      const full = extent(stroke.text ? [...all, ...paths.flat()] : all);
      // A recomputed Bézier extremum can cross zero by a rounding error.
      // Web requires every sampled point to remain on the sheet.
      const mx = clamp(dx, Math.min(0, margin - full.left), Math.max(0, 1 - margin - full.right));
      const my = clamp(dy, Math.min(0, margin - full.top), Math.max(0, 1 - margin - full.bottom));
      if (!mx && !my) return stroke;
      map = p => markPoint(p.xPct + mx, p.yPct + my);
    } else {
      const { left, right, top, bottom } = box;
      const w = right - left, h = bottom - top;
      if (!w || !h || stroke.rotationDeg) return stroke;
      const minW = Math.min(w, (stroke.text ? 44 : 8) / (scale * view.width));
      const minH = Math.min(h, 8 / (scale * view.height));
      let l = grip.includes("l") ? clamp(left + dx, Math.min(left, margin), right - minW) : left;
      let r = grip.includes("r") ? clamp(right + dx, left + minW, Math.max(right, 1 - margin)) : right;
      let t = grip.includes("t") ? clamp(top + dy, Math.min(top, margin), bottom - minH) : top;
      let b = grip.includes("b") ? clamp(bottom + dy, top + minH, Math.max(bottom, 1 - margin)) : bottom;
      // Web and PDF paint the stored frame over the leader. A phone may
      // reflow the text away from the tip, masking a covered leader until
      // the same sheet is opened elsewhere. Stop only the advancing edges.
      if (stroke.text?.kind === "callout") {
        const gapX = 6 / (scale * view.width), gapY = 6 / (scale * view.height);
        for (const p of paths[1]?.slice(0, -1) ?? []) {
          const { xPct: x, yPct: y } = p;
          if (x < l - gapX || x > r + gapX || y < t - gapY || y > b + gapY) continue;
          if (x < left) l = Math.max(l, Math.min(left, x + gapX));
          if (x > right) r = Math.min(r, Math.max(right, x - gapX));
          if (y < top) t = Math.max(t, Math.min(top, y + gapY));
          if (y > bottom) b = Math.min(b, Math.max(bottom, y - gapY));
        }
      }
      map = p => markPoint(
        l === left && r === right ? p.xPct : l + (p.xPct - left) * (r - l) / w,
        t === top && b === bottom ? p.yPct : t + (p.yPct - top) * (b - t) / h,
      );
    }
    // The leader tip and bend stay put during box resizing.
    segments = paths.map((path, i) => path.map((pt, j) =>
      stroke.text && i > 0 && grip !== "move" && j < path.length - 1 ? pt : map(pt)));
    if (mid && shape && "midpoint" in shape) return { ...stroke, points: segments[0]!, geometry: { type: "centerline", segments },
      shape: { ...shape, midpoint: map(mid) } };
  }
  return { ...stroke, points: segments[0]!, geometry: { type: "centerline", segments } };
}

type Anchor = ReturnType<typeof adjustmentGrips>[number];
type Frame = { width: number; height: number };
type Transform = { x: number; y: number; scale: number };

// Compute the same target on the UI thread and when deciding which of
// two close handles received a finger. No grip inherits the page scale.
export function handlePosition(anchor: Anchor, anchors: Anchor[], t: Transform, page: Frame, box: Frame) {
  "worklet";
  const w = t.scale * page.width, h = t.scale * page.height;
  const x = anchor.x * w + t.x, y = anchor.y * h + t.y;
  const hidden = anchor.id.length === 1 && anchors.some(other =>
    other.id.length === 2 && Math.hypot((other.x - anchor.x) * w, (other.y - anchor.y) * h) < 44);
  if (anchor.id !== "move") return { x, y, hidden };
  const top = Math.min(...anchors.map(other => other.y * h + t.y));
  const left = Math.min(...anchors.map(other => other.x * w + t.x));
  const right = Math.max(...anchors.map(other => other.x * w + t.x));
  const candidates = [
    { x, y: y + 46 }, { x, y: top - 46 }, { x: left - 46, y }, { x: right + 46, y },
  ];
  for (const p of candidates) {
    p.x = Math.max(22, Math.min(box.width - 22, p.x));
    p.y = Math.max(22, Math.min(box.height - 88, p.y));
    if (!anchors.some(a => a.id !== "move" && Math.hypot(a.x * w + t.x - p.x, a.y * h + t.y - p.y) < 44)) {
      return { ...p, hidden: false };
    }
  }
  return { ...candidates[0]!, hidden: false };
}

export function closestGrip(hit: Anchor, anchors: Anchor[], dx: number, dy: number, t: Transform, page: Frame, box: Frame) {
  const start = handlePosition(hit, anchors, t, page, box);
  let distance = Math.hypot(dx, dy), best = hit.id;
  for (const a of anchors) {
    const p = handlePosition(a, anchors, t, page, box);
    const d = Math.hypot(p.x - start.x - dx, p.y - start.y - dy);
    if (!p.hidden && d < distance) { distance = d; best = a.id; }
  }
  return best;
}

/**
 * A point on the plan's canvas (screen points) as a fraction of the source
 * page, before the page's display rotation: the inverse of handlePosition's
 * mapping, so a touch on the selection box can be hit-tested like a tap on
 * the page itself.
 */
export function screenToSource(x: number, y: number, t: Transform, page: Frame, rotation = 0) {
  const fx = (x - t.x) / (t.scale * page.width), fy = (y - t.y) / (t.scale * page.height);
  return turnPoint(fx, fy, (360 - rotation) % 360);
}

/** The middle of two touches on the canvas and their spread, for a pinch handed on to the plan. */
export function twoTouchFrame(touches: readonly { pageX: number; pageY: number }[], offset: { x: number; y: number }) {
  const [a, b] = touches;
  if (!a || !b) return null;
  return {
    x: (a.pageX + b.pageX) / 2 - offset.x,
    y: (a.pageY + b.pageY) / 2 - offset.y,
    scale: Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)),
  };
}

/**
 * Where the selection quick bar (44 tall) sits: centred above the selection,
 * below it when there is no room, and always 8pt inside the plan's box on
 * every side, so Delete and More never leave the screen.
 */
export function quickBarPlace(frame: { left: number; top: number; width: number; height: number }, barWidth: number, box: Frame) {
  "worklet";
  const above = frame.top - 44 - 12;
  const below = frame.top + frame.height + 12;
  const top = above >= 8 ? above : below;
  return {
    left: Math.max(8, Math.min(frame.left + frame.width / 2 - barWidth / 2, box.width - barWidth - 8)),
    top: Math.max(8, Math.min(top, box.height - 44 - 8)),
  };
}
