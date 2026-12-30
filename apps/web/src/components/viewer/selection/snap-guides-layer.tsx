import {
  SNAP_GUIDE_COLOR,
  SNAP_GUIDE_DASH_PX,
  SNAP_GUIDE_OVERHANG_PX,
  SNAP_GUIDE_STROKE_PX,
  SNAP_MARK_HALF_PX,
  type SnapGuides,
} from "./mark-snapping";
import { SQUARE_GUIDE_STROKE_PX } from "@/vendor/survey-viewer/src/utils/squareSnap.js";

const fmt = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Survey's snap guides: a dashed line in the selection blue running 24 px
 * past the marks that lined up, with a small X, on a white edge, on each
 * lined-up corner or centre. Drawn in page units; only the line, dashes and marks are sized in
 * screen px.
 */
export function SnapGuidesLayer({ guides, screenToLocal }: { guides: SnapGuides; screenToLocal: number }) {
  const k = Number.isFinite(screenToLocal) && screenToLocal > 0 ? screenToLocal : 1;
  const overhang = SNAP_GUIDE_OVERHANG_PX * k;
  const half = SNAP_MARK_HALF_PX * k;
  const marks = guides.points
    .map(
      ({ x, y }) =>
        `M${fmt(x - half)},${fmt(y - half)}L${fmt(x + half)},${fmt(y + half)}` +
        `M${fmt(x + half)},${fmt(y - half)}L${fmt(x - half)},${fmt(y + half)}`,
    )
    .join("");
  return (
    <g data-snap-guides="" pointerEvents="none">
      {guides.square ? (
        // A shape held at a square or circle (squareSnap.js): corner to corner.
        <line data-square-guide="" {...guides.square} stroke={SNAP_GUIDE_COLOR} strokeWidth={SQUARE_GUIDE_STROKE_PX * k} />
      ) : null}
      {guides.lines.map((line, index) => (
        <line
          key={index}
          data-snap-guide={line.axis}
          x1={line.axis === "x" ? line.value : line.min - overhang}
          y1={line.axis === "x" ? line.min - overhang : line.value}
          x2={line.axis === "x" ? line.value : line.max + overhang}
          y2={line.axis === "x" ? line.max + overhang : line.value}
          stroke={SNAP_GUIDE_COLOR}
          strokeWidth={SNAP_GUIDE_STROKE_PX * k}
          strokeDasharray={`${SNAP_GUIDE_DASH_PX * k} ${SNAP_GUIDE_DASH_PX * k}`}
        />
      ))}
      {marks ? (
        <>
          <path d={marks} stroke="#ffffff" strokeWidth={2.6 * k} strokeLinecap="round" fill="none" />
          <path data-snap-guide-points="" d={marks} stroke={SNAP_GUIDE_COLOR} strokeWidth={1.3 * k} strokeLinecap="round" fill="none" />
        </>
      ) : null}
    </g>
  );
}
