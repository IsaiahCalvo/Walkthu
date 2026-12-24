import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import {
  getPointOnCurve,
  shouldSnapToLinear,
  type LinePoint,
} from "@/vendor/survey-viewer/src/utils/lineGeometry";
import {
  midpointForCurveHandle,
  resolveMidpointHandlePosition,
} from "@/vendor/survey-viewer/src/utils/lineDragMath";

export function editableLine(
  stroke: AnnotationStroke,
  width: number,
  height: number,
) {
  if (
    // Survey: a Length is a line with a measure stamped on it, so it gets the
    // line's two end grabbers (its label follows the ends). Area, perimeter
    // and angle keep their own frames.
    (stroke.measure && stroke.measure.kind !== "length") ||
    stroke.geometry?.type !== "centerline" ||
    !["line", "arrow"].includes(stroke.shape?.kind ?? "")
  )
    return null;
  const shaft = stroke.geometry.segments[0];
  if (!shaft || shaft.length !== 2) return null;
  const toPage = (p: { xPct: number; yPct: number }) => ({
    x: p.xPct * width,
    y: p.yPct * height,
  });
  const start = toPage(shaft[0]!);
  const end = toPage(shaft[shaft.length - 1]!);
  const midpoint = stroke.shape?.midpoint
    ? toPage(stroke.shape.midpoint)
    : null;
  return {
    start,
    end,
    midpoint,
    peak: resolveMidpointHandlePosition(start, end, midpoint),
  };
}

/**
 * A line with one of its three grabbers moved: 0 and 1 are its ends, 2 bends it.
 * `unit` is how many of the points' units make one PDF point.
 */
export function moveLineHandle(
  line: { start: LinePoint; end: LinePoint; midpoint: LinePoint | null },
  handle: number,
  delta: LinePoint,
  unit: number,
  constrain = false,
): { start: LinePoint; end: LinePoint; midpoint: LinePoint | null } {
  let { start, end } = line;
  let peak = resolveMidpointHandlePosition(start, end, line.midpoint);
  const move = (p: LinePoint) => ({ x: p.x + delta.x, y: p.y + delta.y });
  if (handle === 2) peak = move(peak);
  else {
    const fixed = handle === 0 ? end : start;
    const original = handle === 0 ? start : end;
    const at = move(original);
    const dx = at.x - fixed.x,
      dy = at.y - fixed.y;
    const length = Math.max(
      Math.min(
        4 * unit,
        Math.hypot(original.x - fixed.x, original.y - fixed.y),
      ),
      Math.hypot(dx, dy),
    );
    const angle =
      dx || dy
        ? Math.atan2(dy, dx)
        : Math.atan2(original.y - fixed.y, original.x - fixed.x);
    const direction = constrain
      ? (Math.round(angle / (Math.PI / 4)) * Math.PI) / 4
      : angle;
    const point = {
      x: fixed.x + length * Math.cos(direction),
      y: fixed.y + length * Math.sin(direction),
    };
    if (handle === 0) start = point;
    else end = point;
  }
  // Survey's through-point depends on its two ends. Recompute it from the
  // original visible bend so an endpoint drag cannot move the middle handle.
  let bend = handle === 2 || line.midpoint ? midpointForCurveHandle(start, end, peak) : null;
  if (bend && shouldSnapToLinear(handle === 2 ? peak : bend, start, end, 10 * unit)) bend = null;
  return { start, end, midpoint: bend };
}

export function dragLineHandle(
  stroke: AnnotationStroke,
  handle: number,
  delta: LinePoint,
  width: number,
  height: number,
  unit: number,
  constrain: boolean,
) {
  const line = editableLine(stroke, width, height);
  if (!line || !stroke.shape || stroke.geometry?.type !== "centerline")
    return null;
  if (handle === 2 && stroke.measure) return null;
  const { start, end, midpoint: bend } = moveLineHandle(line, handle, delta, unit, constrain);
  const pct = (p: LinePoint) => ({ xPct: p.x / width, yPct: p.y / height });
  const shaft = [pct(start), pct(end)];
  const segments = [shaft];
  const head = stroke.geometry.segments[1];
  if (stroke.shape.kind === "arrow" && head?.length === 3) {
    const before = line.midpoint
      ? getPointOnCurve(line.start, line.end, line.midpoint, 31 / 32)
      : line.start;
    const after = bend ? getPointOnCurve(start, end, bend, 31 / 32) : start;
    const rotation =
      Math.atan2(end.y - after.y, end.x - after.x) -
      Math.atan2(line.end.y - before.y, line.end.x - before.x);
    const cos = Math.cos(rotation),
      sin = Math.sin(rotation);
    segments.push(
      head.map((p, i) => {
        if (i === 1) return shaft[shaft.length - 1]!;
        const x = p.xPct * width - line.end.x,
          y = p.yPct * height - line.end.y;
        return pct({
          x: end.x + x * cos - y * sin,
          y: end.y + x * sin + y * cos,
        });
      }),
    );
  }
  const shape = { ...stroke.shape };
  delete shape.midpoint;
  const result = normalizeAnnotationStroke({
    ...stroke,
    shape: bend ? { ...shape, midpoint: pct(bend) } : shape,
    points: shaft,
    geometry: { type: "centerline", segments },
  });
  return result.ok ? result.value : null;
}
