import type { SelectionBBox } from "./stroke-selection-model";
import type { ResizeCorner } from "./stroke-transform-interaction";
import { HANDLE_RADIUS } from "./selection-handle-look";

const ALL_RESIZE_CORNERS: ResizeCorner[] = ["tl", "tr", "bl", "br"];
const SINGLE_RESIZE_CORNER: ResizeCorner[] = ["br"];
const HANDLE_SIZE_PX = HANDLE_RADIUS * 2; // 11, matching Survey handleStyle.js
const EDGE_PILL_LONG_PX = 28;
const MIN_TARGET_GAP_PX = 4;

export function visibleResizeCorners({
  bbox,
  screenToLocalScale,
}: {
  bbox: SelectionBBox;
  screenToLocalScale: number;
}): ResizeCorner[] {
  const scale =
    Number.isFinite(screenToLocalScale) && screenToLocalScale > 0
      ? screenToLocalScale
      : 1;
  const minimumSpan = (HANDLE_SIZE_PX + MIN_TARGET_GAP_PX) * scale;
  return bbox.width >= minimumSpan && bbox.height >= minimumSpan
    ? ALL_RESIZE_CORNERS
    : SINGLE_RESIZE_CORNER;
}

export function edgePillsFit({
  bbox,
  screenToLocalScale,
}: {
  bbox: SelectionBBox;
  screenToLocalScale: number;
}): boolean {
  const scale =
    Number.isFinite(screenToLocalScale) && screenToLocalScale > 0
      ? screenToLocalScale
      : 1;
  const minimumSpan =
    (HANDLE_SIZE_PX + EDGE_PILL_LONG_PX + MIN_TARGET_GAP_PX * 2) * scale;
  return bbox.width >= minimumSpan && bbox.height >= minimumSpan;
}
