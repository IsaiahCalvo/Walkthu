import { boxTurnOf } from "@/lib/text-markup";
import { canonicalGeometry, type CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import {
  cloudCommands,
  cloudRing,
  DEFAULT_CLOUD_INTENSITY,
  isCloudStroke,
  sampleCloudCommands,
} from "@/lib/markup-geometry/cloud";
import { selectionBBox, type SelectionBBox } from "./stroke-selection-model";
import { turnPoint } from "./rotation";

/**
 * How Survey frames one picked mark (SVGAnnotationLayer.jsx, the default
 * SVGSelectionOverlay call, and svgBoundingBox.js), for Nightly
 * "suite-match":
 * - a rectangle, a text box, a stamp and a callout's box are "border flush": no dashed
 *   frame, no padding, and the grabbers sit on the shape's own edge, not
 *   half a stroke outside it;
 * - a picture has the dashed frame 2 page units clear;
 * - an ellipse's box is measured at its stroke's centre too, but it keeps
 *   the dashed frame 2 page units clear;
 * - everything else (a pen stroke, a cloud) measures its ink, half the
 *   stroke width included, with the dashed frame 2 page units clear (a
 *   cloud's frame is then replaced by its hull, see cloudSelectionFrame);
 * - a text highlight is framed round its words, 2 page units clear, with no
 *   grabbers: Survey shows range grabbers only on a highlight that carries a
 *   character-range model, and its standard box on one that does not
 *   (pdfTextMarkup.js:334-344 getTextMarkupSelectionChrome,
 *   SVGAnnotationLayer.jsx:10616-10625). Walkthru's highlights keep quads
 *   only, so they get the box.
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
  stroke: Pick<CanonicalAnnotationStroke, "shape" | "text" | "lineStyle" | "textMarkup"> & { image?: unknown; counter?: unknown },
): SuiteFrameRule {
  // Survey shows no box round a Counter pin, only its turn dot.
  if (stroke.counter) return { edgeOnly: true, padPt: 0, frame: false };
  if (stroke.textMarkup || stroke.image) return { edgeOnly: true, padPt: 2, frame: true };
  const cloud = stroke.lineStyle === "cloud";
  const kind = stroke.shape?.kind;
  const text = Boolean(stroke.text);
  if (!cloud && (kind === "rect" || text)) {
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
    const angle = boxTurnOf(stroke);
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

/**
 * Survey's cloud frame (cloudAnnotationGeometry.js:305-344,
 * cloudSelectionChrome; drawn at SVGAnnotationLayer.jsx:10577-10619): the box
 * round the outer hull of the crowns, sampled on the stroke's centreline,
 * padded by 1.5 stroke widths (half a stroke to the ink's outer edge, then one
 * stroke of clear air). Measured in the frame's own turn about `center`, so a
 * turned cloud's frame turns with it. The eight grabbers sit on this frame;
 * the resize itself still runs off the mark's own box.
 */
export const CLOUD_FRAME_PAD_STROKE_RATIO = 1.5;

export function cloudSelectionFrame(
  source: CanonicalAnnotationStroke,
  pageWidth: number,
  pageHeight: number,
  unitScale: number,
  center: { x: number; y: number },
  angle = 0,
): SelectionBBox | null {
  if (source.lineStyle !== "cloud") return null;
  const stroke = { ...source, geometry: canonicalGeometry(source) ?? undefined };
  if (!isCloudStroke(stroke) || stroke.geometry?.type !== "centerline") return null;
  const ring = stroke.geometry.segments[0];
  if (!ring || ring.length < 2 || !(pageWidth > 0) || !(pageHeight > 0)) return null;
  const commands = cloudCommands(
    stroke.shape.kind,
    cloudRing(ring, stroke.shape).map((point) => ({ x: point.xPct * pageWidth, y: point.yPct * pageHeight })),
    stroke.shape.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY,
    stroke.widthPx,
    unitScale,
  );
  if (!commands) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const run of sampleCloudCommands(commands, 6)) {
    for (const sample of run) {
      const point = angle ? turnPoint(sample, center, -angle) : sample;
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      left = Math.min(left, point.x);
      top = Math.min(top, point.y);
      right = Math.max(right, point.x);
      bottom = Math.max(bottom, point.y);
    }
  }
  if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
  const pad = Math.max(0, stroke.widthPx) * CLOUD_FRAME_PAD_STROKE_RATIO;
  return {
    left: left - pad,
    top: top - pad,
    width: right - left + pad * 2,
    height: bottom - top + pad * 2,
  };
}
