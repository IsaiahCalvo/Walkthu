import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { markBounds } from "../stroke-layer/mark-clipboard";
import { withFittedTextBoxHeight } from "../stroke-layer/text-box-layout";

/**
 * Snapping for moved and resized marks, as Survey's snapGuides.js does it
 * (Drawboard's numbers): a mark's edges line up with other marks' edges, and
 * its centre with their centres, within 6 screen px; each axis snaps on its
 * own; a dashed blue guide shows what lined up. Alt drags freely, and the
 * snapping switch (Shift+S) turns it off on this device.
 *
 * Boxes are in the page layer's own px (the SVG's local units).
 */

export const SNAP_DISTANCE_PX = 6;
export const SNAP_GUIDE_OVERHANG_PX = 24;
export const SNAP_GUIDE_STROKE_PX = 1.9;
export const SNAP_GUIDE_DASH_PX = 5;
export const SNAP_MARK_HALF_PX = 2.83;
export const SNAP_GUIDE_COLOR = "#4a90e2";
const ALIGN_EPS = 0.01;

export type SnapBox = { left: number; top: number; width: number; height: number };
type Edges = { left: number; top: number; right: number; bottom: number; cx: number; cy: number };
type Feature = { kind: "edge" | "center"; value: number };
export type SnapFeatures = { x: Feature[]; y: Feature[] };
export type SnapGuideLine = { axis: "x" | "y"; value: number; min: number; max: number };
export type SnapGuides = { lines: SnapGuideLine[]; points: Array<{ x: number; y: number }> };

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

export function unionSnapBox(boxes: ReadonlyArray<SnapBox | null>): SnapBox | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const box of boxes) {
    if (!box) continue;
    left = Math.min(left, box.left);
    top = Math.min(top, box.top);
    right = Math.max(right, box.left + box.width);
    bottom = Math.max(bottom, box.top + box.height);
  }
  if (!Number.isFinite(left)) return null;
  return { left, top, width: right - left, height: bottom - top };
}

function edgesOf(box: SnapBox): Edges {
  const right = box.left + Math.max(0, box.width);
  const bottom = box.top + Math.max(0, box.height);
  return { left: box.left, top: box.top, right, bottom, cx: (box.left + right) / 2, cy: (box.top + bottom) / 2 };
}

/** A move snaps every edge and the centre. */
export function moveFeatures(box: SnapBox): SnapFeatures {
  const e = edgesOf(box);
  return {
    x: [
      { kind: "edge", value: e.left },
      { kind: "edge", value: e.right },
      { kind: "center", value: e.cx },
    ],
    y: [
      { kind: "edge", value: e.top },
      { kind: "edge", value: e.bottom },
      { kind: "center", value: e.cy },
    ],
  };
}

function targetValues(edges: Edges, axis: "x" | "y", kind: Feature["kind"]) {
  if (axis === "x") return kind === "center" ? [edges.cx] : [edges.left, edges.right];
  return kind === "center" ? [edges.cy] : [edges.top, edges.bottom];
}

/** The shift on each axis that puts the nearest feature exactly on a target's. */
export function findSnapOffset(features: SnapFeatures, targets: readonly SnapBox[], threshold: number) {
  const result = { dx: 0, dy: 0, snappedX: false, snappedY: false };
  if (!(threshold > 0)) return result;
  const list = targets.map(edgesOf);
  for (const axis of ["x", "y"] as const) {
    let best = Infinity;
    let offset = 0;
    for (const feature of features[axis]) {
      for (const edges of list) {
        for (const value of targetValues(edges, axis, feature.kind)) {
          const distance = Math.abs(value - feature.value);
          if (distance <= threshold && distance < best) {
            best = distance;
            offset = value - feature.value;
          }
        }
      }
    }
    if (best !== Infinity) {
      if (axis === "x") {
        result.dx = offset;
        result.snappedX = true;
      } else {
        result.dy = offset;
        result.snappedY = true;
      }
    }
  }
  return result;
}

/** One guide for every feature of `box` that sits exactly on a target's. */
export function buildSnapGuides(
  box: SnapBox,
  features: SnapFeatures,
  targets: readonly SnapBox[],
): SnapGuides | null {
  const moving = edgesOf(box);
  const list = targets.map(edgesOf);
  const lines: SnapGuideLine[] = [];
  const points: Array<{ x: number; y: number }> = [];
  const addPoint = (x: number, y: number) => {
    if (!points.some((p) => Math.abs(p.x - x) < ALIGN_EPS && Math.abs(p.y - y) < ALIGN_EPS)) {
      points.push({ x, y });
    }
  };
  for (const axis of ["x", "y"] as const) {
    for (const feature of features[axis]) {
      const hits = list.filter((edges) =>
        targetValues(edges, axis, feature.kind).some((value) => Math.abs(value - feature.value) < ALIGN_EPS),
      );
      if (hits.length === 0) continue;
      const spanOf = (edges: Edges): [number, number] => {
        if (feature.kind === "center") {
          const c = axis === "x" ? edges.cy : edges.cx;
          return [c, c];
        }
        return axis === "x" ? [edges.top, edges.bottom] : [edges.left, edges.right];
      };
      let [min, max] = spanOf(moving);
      for (const edges of hits) {
        const [a, b] = spanOf(edges);
        min = Math.min(min, a);
        max = Math.max(max, b);
      }
      const existing = lines.find(
        (line) => line.axis === axis && Math.abs(line.value - feature.value) < ALIGN_EPS,
      );
      if (existing) {
        existing.min = Math.min(existing.min, min);
        existing.max = Math.max(existing.max, max);
      } else {
        lines.push({ axis, value: feature.value, min, max });
      }
      for (const edges of [moving, ...hits]) {
        const [a, b] = spanOf(edges);
        for (const c of a === b ? [a] : [a, b]) {
          if (axis === "x") addPoint(feature.value, c);
          else addPoint(c, feature.value);
        }
      }
    }
  }
  return lines.length > 0 ? { lines, points } : null;
}

const shift = (box: SnapBox, dx: number, dy: number): SnapBox => ({
  ...box,
  left: box.left + dx,
  top: box.top + dy,
});

/** A move: the raw pointer delta, snapped. */
export function snapMove(
  box: SnapBox,
  dx: number,
  dy: number,
  targets: readonly SnapBox[],
  threshold: number,
) {
  const offset = findSnapOffset(moveFeatures(shift(box, dx, dy)), targets, threshold);
  return { dx: dx + offset.dx, dy: dy + offset.dy };
}

/** Guides for where a moved box really ended up (after any page clamp). */
export function moveGuides(box: SnapBox, dx: number, dy: number, targets: readonly SnapBox[]) {
  const shown = shift(box, dx, dy);
  return buildSnapGuides(shown, moveFeatures(shown), targets);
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
  const e = edgesOf(box);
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
    return next > 0.05 ? next : fallback;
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
    const k = offset.snappedX ? scaleX : offset.snappedY ? scaleY : resize.scaleX;
    scaleX = k;
    scaleY = k;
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
  return { scaleX, scaleY, guides: buildSnapGuides(shown, shownFeatures, targets) };
}
