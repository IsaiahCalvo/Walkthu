import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { selectionBBox, type SelectionBBox } from "./stroke-selection-model";
import { turnPoint } from "./rotation";

/**
 * How Survey frames one picked mark (SVGAnnotationLayer.jsx, the default
 * SVGSelectionOverlay call, and svgBoundingBox.js), for Nightly
 * "suite-match":
 * - a rectangle, a text box and a callout's box are "border flush": no dashed
 *   frame, no padding, and the grabbers sit on the shape's own edge, not
 *   half a stroke outside it;
 * - an ellipse's box is measured at its stroke's centre too, but it keeps
 *   the dashed frame 2 page units clear;
 * - everything else (a pen stroke, a cloud) measures its ink, half the
 *   stroke width included, with the dashed frame 2 page units clear;
 * - a text highlight shows no frame (Survey puts range grabbers there).
 */
export type SuiteFrameRule = {
  /** Measure the geometry, not the ink: no half stroke width. */
  edgeOnly: boolean;
  /** Padding between the box and the frame, in page points. */
  padPt: number;
  /** Draw the dashed frame. */
  frame: boolean;
};

export function suiteSelectionFrame(
  stroke: Pick<CanonicalAnnotationStroke, "shape" | "text" | "lineStyle" | "textMarkup">,
): SuiteFrameRule {
  if (stroke.textMarkup) return { edgeOnly: false, padPt: 0, frame: false };
  const cloud = stroke.lineStyle === "cloud";
  const kind = stroke.shape?.kind;
  const text = stroke.text?.kind;
  if (!cloud && (kind === "rect" || text === "text" || text === "callout")) {
    return { edgeOnly: true, padPt: 0, frame: false };
  }
  if (!cloud && kind === "ellipse") return { edgeOnly: true, padPt: 2, frame: true };
  return { edgeOnly: false, padPt: 2, frame: true };
}

/** Survey's group frame stroke opacity (Plan 03: the union box draws at 0.6). */
export const GROUP_FRAME_OPACITY = 0.6;

/**
 * The page-axis box round every picked mark (Survey getAnnotationWorldAABB
 * per member, then their union): each mark's own box, turned by its
 * rotation, measured the way suiteSelectionFrame measures it.
 */
export function unionSelectionBox(
  strokes: ReadonlyArray<CanonicalAnnotationStroke>,
  pageWidth: number,
  pageHeight: number,
): SelectionBBox | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const stroke of strokes) {
    const box = selectionBBox(stroke, pageWidth, pageHeight, 1, {
      halfWidth: !suiteSelectionFrame(stroke).edgeOnly,
    });
    if (!box) continue;
    const angle = stroke.rotationDeg ?? 0;
    const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const corners = [
      { x: box.left, y: box.top },
      { x: box.left + box.width, y: box.top },
      { x: box.left + box.width, y: box.top + box.height },
      { x: box.left, y: box.top + box.height },
    ].map((corner) => (angle ? turnPoint(corner, center, angle) : corner));
    for (const corner of corners) {
      left = Math.min(left, corner.x);
      top = Math.min(top, corner.y);
      right = Math.max(right, corner.x);
      bottom = Math.max(bottom, corner.y);
    }
  }
  if (!Number.isFinite(left)) return null;
  return { left, top, width: right - left, height: bottom - top };
}
