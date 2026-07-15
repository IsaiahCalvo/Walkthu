import type { SelectionBBox } from "./stroke-selection-model";
import type { ResizeCorner } from "./stroke-transform-interaction";

const ALL_RESIZE_CORNERS: ResizeCorner[] = ["tl", "tr", "bl", "br"];
const SINGLE_RESIZE_CORNER: ResizeCorner[] = ["br"];
const HANDLE_SIZE_PX = 10;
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
