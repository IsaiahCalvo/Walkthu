// Map Walkthrough's stored annotation shapes into the normalized
// ExportAnnotation model the adapters consume. This is the ONLY module that
// knows about AnnotationStroke's storage layout (freehand centerline, post-
// erase `outline` rings, `shape` marker) — the writer stays storage-agnostic.
//
// A stroke is classified in the same priority order the renderer uses:
//   1. shape marker present   → square / circle / line (via ../shape kind)
//   2. outline rings present  → filled polygon (post-erase cookie-cutter)
//   3. otherwise              → freehand ink
//
// Highlighter strokes (kind='highlighter') export as ink, not /Highlight:
// Walkthrough highlighter is freehand translucent ink over the plan, not a
// text-markup quad, so /Ink with a CA opacity is the faithful representation.

import type {
  AnnotationShapeKind,
  AnnotationStroke,
} from "@/app/actions/annotation-actions";
import type { PctPoint } from "./coordinate-space";
import type { ExportAnnotation } from "./export-annotation";

/** Minimal shape of a stored annotation row needed for export. */
export type ExportSourceAnnotation = {
  id: string;
  kind: "pen" | "highlighter";
  stroke: AnnotationStroke;
};

function toPctPoints(
  points: ReadonlyArray<{ xPct: number; yPct: number }>,
): PctPoint[] {
  return points
    .filter(
      (p) =>
        p &&
        Number.isFinite(p.xPct) &&
        Number.isFinite(p.yPct),
    )
    .map((p) => ({ xPct: p.xPct, yPct: p.yPct }));
}

/** Axis-aligned percent box that bounds a set of percent points. */
function boundsPct(points: PctPoint[]): {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
} | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.xPct < minX) minX = p.xPct;
    if (p.xPct > maxX) maxX = p.xPct;
    if (p.yPct < minY) minY = p.yPct;
    if (p.yPct > maxY) maxY = p.yPct;
  }
  return {
    leftPct: minX,
    topPct: minY,
    widthPct: maxX - minX,
    heightPct: maxY - minY,
  };
}

function mapShape(
  source: ExportSourceAnnotation,
  shapeKind: AnnotationShapeKind,
): ExportAnnotation | null {
  const points = toPctPoints(source.stroke.points);
  const color = source.stroke.color;
  const strokeWidthPx = source.stroke.widthPx;
  const opacity = source.stroke.opacity;

  if (shapeKind === "line" || shapeKind === "arrow") {
    if (points.length < 2) return null;
    return {
      type: "line",
      id: source.id,
      start: points[0]!,
      end: points[1]!,
      color,
      strokeWidthPx,
      opacity,
      arrow: shapeKind === "arrow",
    };
  }

  // rect / ellipse: anchor points are a (possibly sheared) quad. Export as an
  // axis-aligned Square/Circle bounding the anchors — matches the round-trip
  // contract (PDF /Square and /Circle are axis-aligned rects by spec).
  const box = boundsPct(points);
  if (!box || box.widthPct <= 0 || box.heightPct <= 0) return null;
  const fill = null; // Walkthrough shapes are stroked-only (fill:none).
  if (shapeKind === "rect") {
    return { type: "square", id: source.id, ...box, color, fill, strokeWidthPx, opacity };
  }
  return { type: "circle", id: source.id, ...box, color, fill, strokeWidthPx, opacity };
}

/**
 * Map one stored annotation into a normalized ExportAnnotation, or null when
 * it carries no usable geometry.
 */
export function mapSourceAnnotation(
  source: ExportSourceAnnotation,
): ExportAnnotation | null {
  const stroke = source.stroke;
  if (!stroke || typeof stroke !== "object") return null;

  // 1) Shape marker wins.
  const shapeKind = stroke.shape?.kind;
  if (shapeKind) return mapShape(source, shapeKind);

  // 2) Post-erase outline → filled polygon.
  const rings = stroke.outline?.rings;
  if (Array.isArray(rings) && rings.length > 0) {
    const mappedRings = rings
      .map((ring) => toPctPoints(ring))
      .filter((ring) => ring.length >= 3);
    if (mappedRings.length > 0) {
      return {
        type: "polygon",
        id: source.id,
        rings: mappedRings,
        color: stroke.color,
        fill: stroke.color,
        strokeWidthPx: stroke.widthPx,
        opacity: stroke.opacity,
      };
    }
  }

  // 3) Freehand ink (pen or highlighter).
  const points = toPctPoints(stroke.points);
  if (points.length < 2) return null;
  return {
    type: "ink",
    id: source.id,
    paths: [points],
    color: stroke.color,
    strokeWidthPx: stroke.widthPx,
    opacity: stroke.opacity,
  };
}

/** Map a list of stored annotations, dropping any with no usable geometry. */
export function mapSourceAnnotations(
  sources: ReadonlyArray<ExportSourceAnnotation>,
): ExportAnnotation[] {
  const out: ExportAnnotation[] = [];
  for (const source of sources) {
    const mapped = mapSourceAnnotation(source);
    if (mapped) out.push(mapped);
  }
  return out;
}
