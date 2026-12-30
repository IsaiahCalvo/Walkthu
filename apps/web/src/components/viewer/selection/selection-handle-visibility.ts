import {
  ALL_RESIZE_HANDLES as SURVEY_RESIZE_HANDLES,
  CORNER_RESIZE_HANDLES,
  getAdaptiveSelectionHandleSpec as surveyHandleSpec,
  getSelectionHandleVisualMetrics,
  loneGrabberOutset,
} from "@/vendor/survey-viewer/src/utils/selectionHandleVisibility.js";
import type { ResizeCorner, ResizeHandle } from "./stroke-transform-interaction";

export const ALL_RESIZE_CORNERS = CORNER_RESIZE_HANDLES as ResizeCorner[];
export const ALL_RESIZE_HANDLES = SURVEY_RESIZE_HANDLES as ResizeHandle[];

export type AdaptiveSelectionHandleSpec = {
  corners: ResizeCorner[];
  edges: boolean;
  resizeHandles: ResizeHandle[];
  tier: "all" | "corners" | "single";
  rotationOffset: number;
  edgeHandleShape: "pill" | "dot";
  edgeDotOutset: { x: number; y: number };
  /** How far a small mark's one grabber stands off its corner, so it never hides the mark. */
  loneOutset: number;
};

/**
 * Which grabbers a picked box shows: all eight, the corners, or the bottom
 * right one alone when more would cover the mark. Survey's own rule, from
 * Survey's own file. Pass `phone` wherever the phone's larger grabbers are
 * drawn, or a small mark ends up under four of them.
 */
export function getAdaptiveSelectionHandleSpec({
  bboxWidth,
  bboxHeight,
  screenToLocalScale,
  padding = 0,
  alwaysAllHandles = false,
  phone = false,
}: {
  bboxWidth: number;
  bboxHeight: number;
  screenToLocalScale: number;
  padding?: number;
  /** A revision cloud never drops a grabber: its edge ones become dots. */
  alwaysAllHandles?: boolean;
  phone?: boolean;
}): AdaptiveSelectionHandleSpec {
  const spec = surveyHandleSpec({
    bboxWidth,
    bboxHeight,
    inverseScale: screenToLocalScale,
    padding,
    alwaysAllHandles,
    phone,
  });
  const metrics = getSelectionHandleVisualMetrics(screenToLocalScale, { phone });
  const resizeHandles = spec.resizeHandles as ResizeHandle[];
  return {
    ...spec,
    resizeHandles,
    loneOutset: resizeHandles.length === 1
      ? loneGrabberOutset({
          boxWidth: bboxWidth + padding * 2,
          boxHeight: bboxHeight + padding * 2,
          cornerR: metrics.cornerR,
          minGap: metrics.minGap,
        })
      : 0,
    corners: ALL_RESIZE_CORNERS.filter((corner) => resizeHandles.includes(corner)),
    edges: resizeHandles.length === ALL_RESIZE_HANDLES.length,
  } as AdaptiveSelectionHandleSpec;
}
