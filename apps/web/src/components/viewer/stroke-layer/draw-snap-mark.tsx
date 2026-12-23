import type { DrawSnapTarget } from "@/vendor/survey-viewer/src/utils/drawSnap.js";
import {
  SNAP_CONTENT_COLOR,
  SNAP_GUIDE_DASH_PX,
  SNAP_GUIDE_STROKE_PX,
} from "@/vendor/survey-viewer/src/utils/snapGuides.js";

const MARK_BLUE = "#4a90e2";

/**
 * Survey's sign of what a drawn point landed on: a blue ring on another mark,
 * an orange cross on the plan's own drawing, with the plan's line dashed when
 * the point is along it. Sized in screen px.
 */
export function DrawSnapMark({
  target,
  unitToLocal,
  screenToLocal: k,
}: {
  target: DrawSnapTarget;
  /** The target is in the page's points. */
  unitToLocal: number;
  screenToLocal: number;
}) {
  const x = target.x * unitToLocal;
  const y = target.y * unitToLocal;
  if (!target.content) {
    const r = (target.coarse ? 16 : 5) * k;
    const width = target.coarse ? 2.5 : 1.5;
    return (
      <g data-draw-snap="mark" pointerEvents="none">
        <circle cx={x} cy={y} r={r} fill="none" stroke="#ffffff" strokeWidth={(width + 1.5) * k} />
        <circle cx={x} cy={y} r={r} fill="none" stroke={MARK_BLUE} strokeWidth={width * k} />
      </g>
    );
  }
  const half = (target.coarse ? 9 : 5) * k;
  const cross = `M${x - half} ${y - half}L${x + half} ${y + half}M${x + half} ${y - half}L${x - half} ${y + half}`;
  const along = target.kind !== "end" ? target.segment : undefined;
  return (
    <g data-draw-snap={target.kind ?? "end"} pointerEvents="none">
      {along ? (
        <line
          x1={along[0] * unitToLocal}
          y1={along[1] * unitToLocal}
          x2={along[2] * unitToLocal}
          y2={along[3] * unitToLocal}
          stroke={SNAP_CONTENT_COLOR}
          strokeWidth={SNAP_GUIDE_STROKE_PX * k}
          strokeDasharray={`${SNAP_GUIDE_DASH_PX * k} ${SNAP_GUIDE_DASH_PX * k}`}
        />
      ) : null}
      <path d={cross} stroke="#ffffff" strokeWidth={3 * k} strokeLinecap="round" fill="none" />
      <path d={cross} stroke={SNAP_CONTENT_COLOR} strokeWidth={1.5 * k} strokeLinecap="round" fill="none" />
    </g>
  );
}
