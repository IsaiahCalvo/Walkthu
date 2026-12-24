import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { calloutKnee, calloutTip, withCalloutLeader } from "../stroke-layer/callout-leader";
import { markBounds } from "../stroke-layer/mark-clipboard";
import { unionPickBox } from "./pick-move";
import { transformStroke } from "./stroke-selection-model";

/**
 * Flip on the mark menu, as Survey's (src/utils/flipMarks.js): the pick is
 * mirrored as one piece across the middle of the box it fills. Horizontal is
 * left to right, Vertical is top to bottom. Shapes, lines and ink mirror;
 * words and pictures move over and stay the right way round; a locked mark
 * and a text highlight hold their place.
 */
export type FlipAxis = "horizontal" | "vertical";

export function canFlipMark(stroke: Pick<CanonicalAnnotationStroke, "locked" | "textMarkup">) {
  return !stroke.locked && !stroke.textMarkup;
}

export function flipMarks<T extends { stroke: CanonicalAnnotationStroke }>(
  marks: readonly T[],
  axis: FlipAxis,
  pageWidth: number,
  pageHeight: number,
): Array<{ mark: T; stroke: CanonicalAnnotationStroke }> {
  const box = unionPickBox(marks.map(({ stroke }) => markBounds(stroke)));
  if (!box || !(pageWidth > 0) || !(pageHeight > 0)) return [];
  const across = axis === "horizontal";
  const transform = {
    kind: "resize" as const,
    anchorX: ((box.left + box.right) / 2) * pageWidth,
    anchorY: ((box.top + box.bottom) / 2) * pageHeight,
    scaleX: across ? -1 : 1,
    scaleY: across ? 1 : -1,
  };
  const over = (point: { xPct: number; yPct: number }) => ({
    xPct: across ? box.left + box.right - point.xPct : point.xPct,
    yPct: across ? point.yPct : box.top + box.bottom - point.yPct,
  });
  return marks.flatMap((mark) => {
    if (!canFlipMark(mark.stroke)) return [];
    const stroke = transformStroke(mark.stroke, transform, pageWidth, pageHeight);
    if (!stroke) return [];
    // A callout's arrow mirrors while its box moves over.
    const tip = calloutTip(mark.stroke);
    const knee = calloutKnee(mark.stroke);
    return [{
      mark,
      stroke: tip
        ? withCalloutLeader(stroke, over(tip), pageWidth, pageHeight, knee && over(knee))
        : stroke,
    }];
  });
}
