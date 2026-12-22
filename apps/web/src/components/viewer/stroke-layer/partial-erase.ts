import type { AnnotationRecord } from "@/lib/walkthroughs";
import { eraseStrokeGeometry, strokeGeometryPoints, type StrokeGeometry } from "./geometry-eraser";
import type { StrokePoint } from "./stroke-path";
import { strokeInkPaddingPx, strokePointBounds, type StrokePointBounds } from "./use-eraser-drag";

type Stroke = AnnotationRecord["stroke"];

type MarkErase = {
  /** What is left of the mark; null while the swipe has not cut it. */
  left: StrokeGeometry | "deleted" | null;
  /** How many of the swipe's samples are already cut out of it. */
  applied: number;
  /** The newest part of the swipe could not be cut out of it yet. */
  stuck: boolean;
};

/** One eraser swipe in progress: every mark it has looked at so far. */
export type PartialErase = Map<string, MarkErase>;

const boundsByStroke = new WeakMap<Stroke, StrokePointBounds | null>();

function strokeBounds(stroke: Stroke): StrokePointBounds | null {
  let bounds = boundsByStroke.get(stroke);
  if (bounds === undefined) {
    bounds = strokePointBounds(strokeGeometryPoints(stroke));
    boundsByStroke.set(stroke, bounds);
  }
  return bounds;
}

/** Only drawn ink is cut; a box, a text or a picture is erased whole or not at all. */
function isErasableInk(stroke: Stroke): boolean {
  return !(
    stroke.text || stroke.textMarkup || stroke.image || stroke.shape || stroke.measure ||
    stroke.opacity === 0 || stroke.locked
  );
}

/**
 * Cuts the newest part of a swipe out of the marks under it. Each call only
 * works on the samples a mark has not had yet, on top of what is left of it,
 * so a long swipe across a page of handwriting costs no more per move than a
 * short one.
 */
export function advancePartialErase(
  swipe: PartialErase,
  input: {
    annotations: readonly AnnotationRecord[];
    points: readonly StrokePoint[];
    pageWidth: number;
    pageHeight: number;
    eraserRadiusPx: number;
    screenToPageScale: number;
  },
): { preview: Map<string, StrokeGeometry | "deleted">; stuck: boolean } {
  const { annotations, points, pageWidth, pageHeight, eraserRadiusPx, screenToPageScale } = input;
  const segmentBounds = new Map<number, StrokePointBounds | null>();
  const preview = new Map<string, StrokeGeometry | "deleted">();
  let stuck = false;
  for (const { id, stroke } of annotations) {
    if (!isErasableInk(stroke)) continue;
    let mark = swipe.get(id);
    if (!mark) {
      mark = { left: null, applied: 0, stuck: false };
      swipe.set(id, mark);
    }
    if (mark.left !== "deleted" && mark.applied < points.length) {
      const from = Math.max(0, mark.applied - 1);
      let swept = segmentBounds.get(from);
      if (swept === undefined) {
        swept = strokePointBounds(points.slice(from));
        segmentBounds.set(from, swept);
      }
      const ink = strokeBounds(stroke);
      const reach = eraserRadiusPx * screenToPageScale + strokeInkPaddingPx(stroke);
      const near = Boolean(ink && swept) &&
        ink!.right >= swept!.left - reach / pageWidth &&
        ink!.left <= swept!.right + reach / pageWidth &&
        ink!.bottom >= swept!.top - reach / pageHeight &&
        ink!.top <= swept!.bottom + reach / pageHeight;
      if (!near) {
        mark.applied = points.length;
        mark.stuck = false;
      } else {
        const result = eraseStrokeGeometry({
          stroke: mark.left ?? stroke,
          eraserPoints: points.slice(from),
          pageWidth,
          pageHeight,
          eraserRadiusPx,
          screenToPageScale,
        });
        // The cut can fail on one exact spot: the next move tries this part
        // again, a little longer.
        mark.stuck = result.kind === "rejected";
        if (!mark.stuck) mark.applied = points.length;
        if (result.kind === "updated") mark.left = result.geometry;
        else if (result.kind === "deleted") mark.left = "deleted";
      }
    }
    if (mark.left) preview.set(id, mark.left);
    if (mark.stuck) stuck = true;
  }
  return { preview, stuck };
}
