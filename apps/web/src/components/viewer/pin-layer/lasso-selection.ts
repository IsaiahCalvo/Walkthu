import {
  doesGeometryCrossLasso, isGeometryFullyInsideLasso,
  type LassoGeometry, type LassoMode, type LassoPoint,
} from "@/vendor/survey-selection/lassoGeometry";
import type { MarqueeSelectable } from "./marquee-selection";

function paintedOutline(item: MarqueeSelectable): LassoGeometry {
  const { left, top, right, bottom } = item.bounds;
  if (!item.geometry) {
    const corners = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
    return { bounds: item.bounds, outlines: [corners], interiorSelectable: true };
  }

  const { points, strokeWidth, interiorSelectable = false } = item.geometry;
  const radius = strokeWidth / 2;
  const outlines: LassoPoint[][] = interiorSelectable ? [[...points]] : [];
  // Give Survey the painted width of the segments and round end caps. A
  // bent stroke can leave a large empty region inside its bounding box.
  for (let i = 0; i < points.length; i++) {
    const point = points[i]!;
    if (radius > 0) {
      const cap = Array.from({ length: 16 }, (_, step) => ({
        x: point.x + radius * Math.cos(step * Math.PI / 8),
        y: point.y + radius * Math.sin(step * Math.PI / 8),
      }));
      outlines.push(cap);
    }
    const next = points[i + 1];
    if (!next) continue;
    const length = Math.hypot(next.x - point.x, next.y - point.y) || 1;
    const x = -(next.y - point.y) * radius / length;
    const y = (next.x - point.x) * radius / length;
    outlines.push([
      { x: point.x + x, y: point.y + y }, { x: next.x + x, y: next.y + y },
      { x: next.x - x, y: next.y - y }, { x: point.x - x, y: point.y - y },
    ]);
  }
  if (outlines.length === 0) outlines.push([...points]);
  return { bounds: item.bounds, outlines, interiorSelectable };
}

export function resolveLassoSelection(
  items: readonly MarqueeSelectable[], trail: readonly LassoPoint[], mode: LassoMode,
): string[] {
  const hits = new Map<string, boolean>();
  for (const item of items) {
    const geometry = paintedOutline(item);
    // A single annotation can contain several ink strokes. A window must
    // contain every one; a crossing or fence only needs to touch one.
    const hit = mode === "window"
      ? (hits.get(item.id) ?? true) && isGeometryFullyInsideLasso(geometry, trail)
      : (hits.get(item.id) ?? false) || doesGeometryCrossLasso(geometry, trail, { fenceOnly: mode === "fence" });
    hits.set(item.id, hit);
  }
  return Array.from(hits).filter(([, hit]) => hit).map(([id]) => id);
}
