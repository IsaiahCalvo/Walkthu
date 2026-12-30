import type { SelectionBBox } from "./stroke-selection-model";
import type { ResizeCorner, ResizeEdge, ResizeHandle } from "./stroke-transform-interaction";
import {
  clampHandleScale,
  HANDLE_RADIUS,
  SELECTION_ROTATE_OFFSET_PX,
} from "./selection-handle-look";

export const ALL_RESIZE_CORNERS: ResizeCorner[] = ["tl", "tr", "bl", "br"];
export const ALL_RESIZE_EDGES: ResizeEdge[] = ["mt", "mb", "ml", "mr"];
export const ALL_RESIZE_HANDLES: ResizeHandle[] = [
  ...ALL_RESIZE_CORNERS,
  ...ALL_RESIZE_EDGES,
];
const SINGLE_RESIZE_CORNER: ResizeCorner[] = ["br"];
const HANDLE_SIZE_PX = HANDLE_RADIUS * 2; // 11, matching Survey handleStyle.js
const EDGE_PILL_LONG_PX = 28;
const EDGE_PILL_SHORT_PX = 8;
const ROTATION_RADIUS_PX = 10;
const MIN_TARGET_GAP_PX = 4;
/** A phone's larger grabbers, as drawn (selection-handle-look.ts PHONE_*). */
const PHONE_CORNER_RADIUS_PX = 8;
const PHONE_PILL_SHORT_PX = 10;
const PHONE_ROTATION_RADIUS_PX = 12;

export type AdaptiveSelectionHandleSpec = {
  corners: ResizeCorner[];
  edges: boolean;
  resizeHandles: ResizeHandle[];
  tier: "all" | "corners" | "single";
  rotationOffset: number;
  edgeHandleShape: "pill" | "dot";
  edgeDotOutset: { x: number; y: number };
};

function edgeDotOutset(spanToNeighbour: number, spanAcross: number, need: number): number {
  const clearNeighbours =
    spanToNeighbour >= need
      ? 0
      : Math.sqrt(Math.max(0, need * need - spanToNeighbour * spanToNeighbour));
  const clearOpposite = Math.max(0, (need - spanAcross) / 2);
  return Math.max(clearNeighbours, clearOpposite);
}

/**
 * Matches Survey src/utils/selectionHandleVisibility.js getAdaptiveSelectionHandleSpec:
 * evaluates corners and edge pills on the padded box, falls back to outward-pushed
 * corner-sized dots when alwaysAllHandles is true (revision clouds), and keeps the
 * rotation handle clear of any top edge dot.
 */
export function getAdaptiveSelectionHandleSpec({
  bboxWidth,
  bboxHeight,
  screenToLocalScale,
  padding = 0,
  alwaysAllHandles = false,
  suite = false,
  phone = false,
}: {
  bboxWidth: number;
  bboxHeight: number;
  screenToLocalScale: number;
  padding?: number;
  alwaysAllHandles?: boolean;
  /**
   * Nightly "suite-match": as Survey, the rotate offset and the edge dots'
   * outset use the unclamped scale too (Survey passes its raw inverse scale
   * to getSelectionHandleVisualMetrics here).
   */
  suite?: boolean;
  /** The phone layout: its larger grabbers need more room (Survey's `phone`). */
  phone?: boolean;
}): AdaptiveSelectionHandleSpec {
  const rawScale =
    Number.isFinite(screenToLocalScale) && screenToLocalScale > 0
      ? screenToLocalScale
      : 1;
  const visualScale = suite ? rawScale : clampHandleScale(rawScale);
  const width = Math.max(0, Number(bboxWidth) || 0);
  const height = Math.max(0, Number(bboxHeight) || 0);
  const pad = Math.max(0, Number(padding) || 0);
  const boxW = width + pad * 2;
  const boxH = height + pad * 2;

  const cornerRadiusPx = phone ? PHONE_CORNER_RADIUS_PX : HANDLE_RADIUS;
  const cornerR = cornerRadiusPx * rawScale;
  const minGap = MIN_TARGET_GAP_PX * rawScale;
  const hPillW = EDGE_PILL_LONG_PX * rawScale;
  const vPillH = EDGE_PILL_LONG_PX * rawScale;

  const cornersFit =
    boxW >= cornerR * 2 + minGap && boxH >= cornerR * 2 + minGap;
  const allFit =
    cornersFit &&
    boxW >= cornerR * 2 + hPillW + minGap * 2 &&
    boxH >= cornerR * 2 + vPillH + minGap * 2;

  const resizeHandles: ResizeHandle[] =
    allFit || alwaysAllHandles
      ? ALL_RESIZE_HANDLES
      : cornersFit
        ? ALL_RESIZE_CORNERS
        : SINGLE_RESIZE_CORNER;

  const edgeHandleShape: "pill" | "dot" =
    allFit || !alwaysAllHandles ? "pill" : "dot";

  const visualCornerR = cornerRadiusPx * visualScale;
  const visualMinGap = MIN_TARGET_GAP_PX * visualScale;
  const visualRotR = (phone ? PHONE_ROTATION_RADIUS_PX : ROTATION_RADIUS_PX) * visualScale;
  const dotNeed = visualCornerR * 2 + visualMinGap;
  const outset =
    edgeHandleShape === "dot"
      ? {
          x: edgeDotOutset(boxH / 2, boxW, dotNeed),
          y: edgeDotOutset(boxW / 2, boxH, dotNeed),
        }
      : { x: 0, y: 0 };

  const topHandleHalfHeight =
    edgeHandleShape === "dot"
      ? visualCornerR + outset.y
      : allFit
        ? ((phone ? PHONE_PILL_SHORT_PX : EDGE_PILL_SHORT_PX) / 2) * visualScale
        : visualCornerR;
  const rotationOffset = Math.max(
    SELECTION_ROTATE_OFFSET_PX * visualScale,
    visualRotR + topHandleHalfHeight + visualMinGap,
  );

  // What shows is asked at the raw scale, as Survey; what is drawn uses the visual one.

  return {
    corners:
      allFit || alwaysAllHandles || cornersFit
        ? ALL_RESIZE_CORNERS
        : SINGLE_RESIZE_CORNER,
    edges: allFit || alwaysAllHandles,
    resizeHandles,
    tier: allFit ? "all" : cornersFit ? "corners" : "single",
    rotationOffset,
    edgeHandleShape,
    edgeDotOutset: outset,
  };
}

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
