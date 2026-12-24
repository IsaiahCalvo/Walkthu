import {
  drawSnapEventOptions,
  resolveDrawSnap,
  type DrawSnapTarget,
  type SnapPoint,
} from "@/vendor/survey-viewer/src/utils/drawSnap.js";
import { readSnapContent } from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";
import { isSnapFreeModifier } from "@/vendor/survey-viewer/src/utils/snapGuides.js";
import type { PlanSnapIndex } from "@/lib/plan-snap";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { editableLine } from "./line-edit";
import { editablePoly } from "./poly-edit";
import type { StrokePoint } from "./stroke-path";

/**
 * Drawing that snaps, on Survey's drawSnap.js: a line's end or a shape's
 * corner lands on another mark's end or corner, then on the plan's own line
 * ends, middles and lines, within 8 screen px. Shift locks the angle. Alt
 * draws freely.
 */
const SNAPPING_TOOLS = new Set([
  "shape-line",
  "shape-arrow",
  "shape-polyline",
  "shape-polygon",
  "measure-length",
  "measure-area",
  "measure-perimeter",
  "measure-angle",
  "measure-polylength",
  "measure-wall-area",
  "measure-volume",
]);

export function snapsWhileDrawing(tool: string) {
  return SNAPPING_TOOLS.has(tool);
}

type Mark = { id: string; stroke: AnnotationStroke };

/** Every line end and corner on the page, as fractions of it. */
export function markSnapPoints(
  marks: ReadonlyArray<Mark>,
  /** The mark being reshaped keeps its other corners, not the one that moves. */
  moving?: { id: string; index: number },
): StrokePoint[] {
  return marks.flatMap(({ id, stroke }) => {
    if (!(stroke.opacity > 0)) return [];
    const line = editableLine(stroke, 1, 1);
    const points = line ? [line.start, line.end] : (editablePoly(stroke, 1, 1)?.points ?? []);
    return points
      .filter((_, index) => moving?.id !== id || moving.index !== index)
      .map((point) => ({ xPct: point.x, yPct: point.y }));
  });
}

/** Pulls a point back along its line until it is on the page. */
function ontoPage(anchor: SnapPoint | null, point: SnapPoint, width: number, height: number): SnapPoint {
  if (!anchor) return point;
  const reach = (from: number, to: number, max: number) =>
    to > max ? (max - from) / (to - from) : to < 0 ? from / (from - to) : 1;
  const t = Math.max(0, Math.min(1, reach(anchor.x, point.x, width), reach(anchor.y, point.y, height)));
  return t === 1 ? point : { x: anchor.x + (point.x - anchor.x) * t, y: anchor.y + (point.y - anchor.y) * t };
}

export function snapDrawnPoint({
  anchor,
  point,
  event,
  page,
  unitsPerScreenPx,
  marks,
  plan,
  enabled,
}: {
  anchor: StrokePoint | null;
  point: StrokePoint;
  event: { shiftKey: boolean; altKey: boolean; ctrlKey?: boolean; metaKey?: boolean; pointerType?: string };
  /** The page in points. */
  page: { width: number; height: number };
  unitsPerScreenPx: number;
  marks: ReadonlyArray<StrokePoint>;
  plan: PlanSnapIndex | null;
  /** The snapping switch (Shift+S). */
  enabled: boolean;
}): { point: StrokePoint; target: DrawSnapTarget | null } {
  const toPage = (p: StrokePoint) => ({ x: p.xPct * page.width, y: p.yPct * page.height });
  const from = anchor ? toPage(anchor) : null;
  const pulls = enabled && !isSnapFreeModifier(event);
  const options = drawSnapEventOptions(event, unitsPerScreenPx);
  const snapped = resolveDrawSnap(from, toPage(point), {
    ...options,
    angleAssistDeg: enabled ? options.angleAssistDeg : 0,
    endpointSnap: pulls,
    candidates: pulls ? marks.map(toPage) : [],
    contentSnap: pulls && plan && readSnapContent() ? (at, tolerance, query) => plan.query(at.x, at.y, tolerance, query) : null,
  });
  const at = snapped.endpoint ? snapped.point : ontoPage(from, snapped.point, page.width, page.height);
  return { point: { xPct: at.x / page.width, yPct: at.y / page.height }, target: snapped.endpoint };
}
