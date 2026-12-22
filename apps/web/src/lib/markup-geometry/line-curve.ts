import type { AnnotationPoint } from "@/lib/annotation-mutation";
import { getPointOnCurve } from "@/vendor/survey-viewer/src/utils/lineGeometry";

/** Stored lines keep their two ends and through-point. Paint, hits and PDF
 * export all use the same sampled quadratic between them. */
export function visibleLineSegments(
  segments: AnnotationPoint[][],
  middle?: AnnotationPoint,
) {
  const shaft = segments[0];
  if (!middle || shaft?.length !== 2) return segments;
  const xy = (point: AnnotationPoint) => ({ x: point.xPct, y: point.yPct });
  const start = xy(shaft[0]!);
  const end = xy(shaft[1]!);
  const through = xy(middle);
  const curve = Array.from({ length: 33 }, (_, index) => {
    const point = getPointOnCurve(start, end, through, index / 32);
    return { xPct: point.x, yPct: point.y };
  });
  return [curve, ...segments.slice(1)];
}
