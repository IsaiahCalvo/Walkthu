// Bounding-box utilities for the SVG selection overlay. Ported from Survey's
// svgBoundingBox.js, reduced to what strokes need: point-cloud bboxes, union
// bboxes for multi-select, and the 9 handle positions.

import type { BBox, PixelPoint } from "./selection-transform-math";

export type HandlePositions = {
  tl: PixelPoint;
  tr: PixelPoint;
  bl: PixelPoint;
  br: PixelPoint;
  mt: PixelPoint;
  mb: PixelPoint;
  ml: PixelPoint;
  mr: PixelPoint;
  mtr: PixelPoint;
};

/**
 * Tight bbox of a set of page-px point lists (stroke centerline plus outline
 * rings when present), padded by `padPx` on every side so the frame wraps the
 * drawn ink rather than the ideal centerline.
 */
export function pointsBBox(
  pointLists: ReadonlyArray<ReadonlyArray<PixelPoint>>,
  padPx = 0,
): BBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const points of pointLists) {
    for (const p of points) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (minX === Infinity) return null;
  const pad = Math.max(0, padPx);
  return {
    left: minX - pad,
    top: minY - pad,
    width: maxX - minX + pad * 2,
    height: maxY - minY + pad * 2,
  };
}

/** Union bbox of multiple bboxes — the multi-select group frame. */
export function unionBBox(bboxes: ReadonlyArray<BBox>): BBox | null {
  if (bboxes.length === 0) return null;
  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;
  for (const bbox of bboxes) {
    if (bbox.left < minLeft) minLeft = bbox.left;
    if (bbox.top < minTop) minTop = bbox.top;
    if (bbox.left + bbox.width > maxRight) maxRight = bbox.left + bbox.width;
    if (bbox.top + bbox.height > maxBottom) maxBottom = bbox.top + bbox.height;
  }
  return {
    left: minLeft,
    top: minTop,
    width: maxRight - minLeft,
    height: maxBottom - minTop,
  };
}

/**
 * The 9 handle positions for a selection overlay. `mtr` is a placeholder 40px
 * above the top-center; the overlay recomputes it with the adaptive
 * rotationOffset from selection-handle-visibility.
 */
export function getHandlePositions(bbox: BBox, padding = 6): HandlePositions {
  const { left, top, width, height } = bbox;
  return {
    tl: { x: left - padding, y: top - padding },
    tr: { x: left + width + padding, y: top - padding },
    bl: { x: left - padding, y: top + height + padding },
    br: { x: left + width + padding, y: top + height + padding },
    mt: { x: left + width / 2, y: top - padding },
    mb: { x: left + width / 2, y: top + height + padding },
    ml: { x: left - padding, y: top + height / 2 },
    mr: { x: left + width + padding, y: top + height / 2 },
    mtr: { x: left + width / 2, y: top - padding - 40 },
  };
}
