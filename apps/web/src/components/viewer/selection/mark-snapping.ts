import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { markBounds } from "../stroke-layer/mark-clipboard";
import { withFittedTextBoxHeight } from "../stroke-layer/text-box-layout";
import {
  boxEdges,
  buildSnapGuides,
  findSnapOffset,
  shiftBox,
  snapFeatures,
  type SnapBox,
  type SnapFeatures,
} from "@/vendor/survey-viewer/src/utils/snapGuides.js";

export {
  buildSnapGuides,
  findSnapOffset,
  SNAP_DISTANCE_PX,
  SNAP_GUIDE_DASH_PX,
  SNAP_GUIDE_OVERHANG_PX,
  SNAP_GUIDE_STROKE_PX,
  SNAP_MARK_HALF_PX,
  snapFeatures as moveFeatures,
  unionBox as unionSnapBox,
  withSquareGuide,
} from "@/vendor/survey-viewer/src/utils/snapGuides.js";
export type {
  SnapBox,
  SnapFeatures,
  SnapGuideLine,
  SnapGuides,
} from "@/vendor/survey-viewer/src/utils/snapGuides.js";

/**
 * Snapping for moved and resized marks, on Survey's snapGuides.js
 * (Drawboard's numbers): a mark's edges line up with other marks' edges, and
 * its centre with their centres, within 6 screen px; each axis snaps on its
 * own; a dashed blue guide shows what lined up. Alt drags freely, and the
 * snapping switch (Shift+S) turns it off on this device.
 *
 * Boxes are in the page layer's own px (the SVG's local units).
 */

export const SNAP_GUIDE_COLOR = "#4a90e2";

const STORAGE_KEY = "walkthrough.markSnapping";
const listeners = new Set<() => void>();

/** Snapping is on unless switched off on this device. */
export function readMarkSnapping(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function writeMarkSnapping(on: boolean) {
  try {
    if (on) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, "off");
  } catch {
    // Private windows may refuse storage; the switch then lasts this page.
  }
  for (const listener of listeners) listener();
}

export function subscribeMarkSnapping(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Shift+S, with no other key held. */
export function isSnapToggleKey(event: {
  key: string;
  code?: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}) {
  if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false;
  return event.code === "KeyS" || event.key === "S" || event.key === "s";
}

/**
 * Freehand ink has no real edges (its box is wobble), and text highlights
 * belong to the PDF's words, so neither snaps nor pulls other marks.
 */
export function isSnappableStroke(stroke: CanonicalAnnotationStroke) {
  if (stroke.textMarkup) return false;
  return Boolean(stroke.shape || stroke.text || stroke.image || stroke.measure);
}

export function strokeSnapBox(
  stroke: CanonicalAnnotationStroke,
  pageWidth: number,
  pageHeight: number,
): SnapBox | null {
  const bounds = markBounds(withFittedTextBoxHeight(stroke, pageWidth, pageHeight));
  if (!bounds) return null;
  return {
    left: bounds.left * pageWidth,
    top: bounds.top * pageHeight,
    width: (bounds.right - bounds.left) * pageWidth,
    height: (bounds.bottom - bounds.top) * pageHeight,
  };
}

/** A move: the raw pointer delta, snapped. */
export function snapMove(
  box: SnapBox,
  dx: number,
  dy: number,
  targets: readonly SnapBox[],
  threshold: number,
) {
  const offset = findSnapOffset(snapFeatures(shiftBox(box, dx, dy)), targets, threshold);
  return { dx: dx + offset.dx, dy: dy + offset.dy };
}

/** Guides for where a moved box really ended up (after any page clamp). */
export function moveGuides(box: SnapBox, dx: number, dy: number, targets: readonly SnapBox[]) {
  const shown = shiftBox(box, dx, dy);
  return buildSnapGuides(shown, snapFeatures(shown), targets);
}

/**
 * A resize of an upright mark: the dragged edge(s) pull to other marks'
 * edges. `scale` maps a coordinate on each axis from the anchor; the result
 * is the snapped scale and the guides.
 */
export function snapResize(
  box: SnapBox,
  resize: { anchorX: number; anchorY: number; scaleX: number; scaleY: number },
  dragged: { x: "left" | "right" | null; y: "top" | "bottom" | null },
  keepProportions: boolean,
  targets: readonly SnapBox[],
  threshold: number,
) {
  const e = boxEdges(box);
  if (!e) return { scaleX: resize.scaleX, scaleY: resize.scaleY, guides: null, heldX: false, heldY: false };
  const mapX = (x: number, s: number) => resize.anchorX + (x - resize.anchorX) * s;
  const mapY = (y: number, s: number) => resize.anchorY + (y - resize.anchorY) * s;
  const sourceX = dragged.x ? e[dragged.x] : null;
  const sourceY = dragged.y ? e[dragged.y] : null;
  const features: SnapFeatures = {
    x: sourceX === null ? [] : [{ kind: "edge", value: mapX(sourceX, resize.scaleX) }],
    y: sourceY === null ? [] : [{ kind: "edge", value: mapY(sourceY, resize.scaleY) }],
  };
  const offset = findSnapOffset(features, targets, threshold);
  const scaleFor = (source: number, anchor: number, target: number, fallback: number) => {
    const span = source - anchor;
    if (Math.abs(span) < 1e-6) return fallback;
    const next = (target - anchor) / span;
    // A flipped side snaps on its own side of the fixed one.
    return Math.abs(next) > 0.05 && next < 0 === fallback < 0 ? next : fallback;
  };
  let { scaleX, scaleY } = resize;
  if (offset.snappedX && sourceX !== null) {
    scaleX = scaleFor(sourceX, resize.anchorX, features.x[0]!.value + offset.dx, scaleX);
  }
  if (offset.snappedY && sourceY !== null) {
    scaleY = scaleFor(sourceY, resize.anchorY, features.y[0]!.value + offset.dy, scaleY);
  }
  if (keepProportions) {
    // One axis decides; the other follows so the shape keeps its proportions.
    const k = Math.abs(offset.snappedX ? scaleX : offset.snappedY ? scaleY : resize.scaleX);
    scaleX = resize.scaleX < 0 ? -k : k;
    scaleY = resize.scaleY < 0 ? -k : k;
  }
  const shownFeatures: SnapFeatures = {
    x: sourceX === null ? [] : [{ kind: "edge", value: mapX(sourceX, scaleX) }],
    y: sourceY === null ? [] : [{ kind: "edge", value: mapY(sourceY, scaleY) }],
  };
  const shown: SnapBox = {
    left: Math.min(mapX(e.left, scaleX), mapX(e.right, scaleX)),
    top: Math.min(mapY(e.top, scaleY), mapY(e.bottom, scaleY)),
    width: Math.abs(mapX(e.right, scaleX) - mapX(e.left, scaleX)),
    height: Math.abs(mapY(e.bottom, scaleY) - mapY(e.top, scaleY)),
  };
  return {
    scaleX,
    scaleY,
    guides: buildSnapGuides(shown, shownFeatures, targets),
    heldX: offset.snappedX,
    heldY: offset.snappedY,
  };
}
