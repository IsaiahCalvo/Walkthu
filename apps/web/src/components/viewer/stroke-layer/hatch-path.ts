import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { canHoldHatch } from "@/lib/markup-geometry/hatch";
import { hatchSegments, strokeHatchShape } from "@/lib/markup-geometry/hatch-lines";

type Segment = ReturnType<typeof hatchSegments>[number];

// Marks redraw on every pointer move; the lines only change with the stroke.
const cache = new WeakMap<object, { key: string; segments: Segment[] }>();

/**
 * A mark's hatch lines in page fractions, or an empty list. An erased shape
 * (an outline now) drops its hatch, as Survey's does.
 */
export function strokeHatchSegments(
  stroke: Pick<AnnotationStroke, "shape" | "geometry" | "points" | "measure" | "widthPx" | "lineStyle" | "rotationDeg">,
  widthPt: number,
  heightPt: number,
): Segment[] {
  const pattern = stroke.shape?.hatch;
  if (!pattern || !canHoldHatch(stroke.shape?.kind) || stroke.measure) return [];
  if (stroke.geometry && stroke.geometry.type !== "centerline") return [];
  const ring = stroke.geometry ? stroke.geometry.segments[0] : stroke.points;
  if (!ring) return [];
  const key = `${pattern}:${widthPt}:${heightPt}`;
  const hit = cache.get(stroke);
  if (hit?.key === key) return hit.segments;
  const segments = hatchSegments(ring, pattern, widthPt, heightPt, strokeHatchShape(stroke));
  cache.set(stroke, { key, segments });
  return segments;
}

/** The hatch lines as one SVG path on a page drawn `width` x `height`. */
export function hatchSvgPath(segments: readonly Segment[], width: number, height: number): string {
  return segments
    .map(([a, b]) => `M${a.xPct * width} ${a.yPct * height}L${b.xPct * width} ${b.yPct * height}`)
    .join("");
}
