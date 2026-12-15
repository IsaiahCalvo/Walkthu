import { markLines } from "./markLines";
import { calloutFrame, insideFill, markFill, markHitTest, markTextLayout, textHitRings, transparentColor, type MarkPoint, type PlanMark } from "./marks";
import { pickPlanMark, updatablePlanMark } from "./markSelection";

export type BatchTool = "Tap" | "Box" | "Lasso";
export type BatchGesture = {
  tool: BatchTool;
  removing: boolean;
  selected: PlanMark[];
  busy: boolean;
  choose: (hits: PlanMark[]) => void;
};

// A box on the raster must never pick up calibration lines, layer members,
// linked records, or unpainted web geometry simply because they're inside it.
export function batchEligible(mark: PlanMark) {
  if (!updatablePlanMark(mark)) return false;
  const { stroke } = mark;
  if (stroke.text) return !transparentColor(stroke.color);
  return Boolean(markFill(stroke)) || (stroke.opacity > 0 && !transparentColor(stroke.color));
}

function drawnPaths(mark: PlanMark, width: number, height: number) {
  const layout = markTextLayout(mark.stroke, width, height);
  if (layout) {
    const frame = calloutFrame(mark.stroke);
    const painted = frame && (frame.border || (frame.fill !== "none" && frame.fillOpacity > 0));
    const rings = textHitRings(layout) ?? [];
    if (painted) rings.push(layout.frame);
    return [...rings, ...layout.leaders];
  }
  const { paths, heads } = markLines(mark.stroke, width, height);
  return [...paths, ...heads.map(head => head.points)];
}

export function batchBounds(mark: PlanMark, width: number, height: number) {
  let left = 1, right = 0, top = 1, bottom = 0;
  for (const path of drawnPaths(mark, width, height)) for (const p of path) {
    left = Math.min(left, p.xPct);
    right = Math.max(right, p.xPct);
    top = Math.min(top, p.yPct);
    bottom = Math.max(bottom, p.yPct);
  }
  const pad = Math.max(3, mark.stroke.widthPx / 2 + 1);
  return { left: left * width - pad, top: top * height - pad,
    width: (right - left) * width + 2 * pad, height: (bottom - top) * height + 2 * pad };
}

export function selectionOutline(tool: BatchTool, path: MarkPoint[]) {
  const a = path[0], b = path.at(-1);
  if (!a || !b || tool === "Tap") return [];
  if (tool === "Lasso") return [...path, a];
  return [a, { xPct: b.xPct, yPct: a.yPct }, b, { xPct: a.xPct, yPct: b.yPct }, a];
}

export function marksInGesture(marks: PlanMark[], tool: BatchTool, path: MarkPoint[],
  width: number, height: number, zoom: number) {
  const start = path[0];
  if (!start || ![width, height, zoom].every(n => Number.isFinite(n) && n > 0)) return [];
  if (tool === "Tap") {
    // Pick before filtering. A locked mark on top must not allow a tap
    // through to an unrelated editable mark underneath it.
    const hit = pickPlanMark(marks, start, width, height, zoom);
    return hit && batchEligible(hit) ? [hit] : [];
  }
  const outline = selectionOutline(tool, path);
  if (outline.length < 4) return [];
  let twiceArea = 0;
  for (let i = 1; i < outline.length; i++) {
    const a = outline[i - 1]!, b = outline[i]!;
    twiceArea += a.xPct * b.yPct - b.xPct * a.yPct;
  }
  if (Math.abs(twiceArea) * width * height < 32) return [];
  // Crossing selection: include marks touched by the boundary and paths
  // wholly inside it. Use fitted callout frames, leaders and curved lines.
  const crossed = markHitTest(outline, width, height, zoom, "select", 0);
  return marks.filter(mark => batchEligible(mark) && (crossed(mark.stroke) ||
    drawnPaths(mark, width / zoom, height / zoom).some(segment => segment[0] && insideFill(segment[0], [outline]))));
}
