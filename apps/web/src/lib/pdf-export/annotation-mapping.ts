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

import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import type { PctPoint } from "./coordinate-space";
import type { ExportAnnotation } from "./export-annotation";
import { UnsupportedPdfExportError } from "./errors";

/** Minimal shape of a stored annotation row needed for export. */
export type ExportSourceAnnotation = {
  id: string;
  kind: "pen" | "highlighter";
  stroke: CanonicalAnnotationStroke;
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

function mapShape(
  source: ExportSourceAnnotation,
  shapeKind: NonNullable<CanonicalAnnotationStroke["shape"]>["kind"],
): ExportAnnotation[] {
  if (source.stroke.geometry.type !== "centerline") return [];
  const color = source.stroke.color;
  const strokeWidthPx = source.stroke.widthPx;
  const opacity = source.stroke.opacity;
  const lineStyle = source.stroke.lineStyle === "cloud" ? undefined : source.stroke.lineStyle;

  if (shapeKind === "line") {
    const shaft = source.stroke.geometry.segments[0];
    const endpoints = toPctPoints(shaft ?? []);
    if (endpoints.length !== 2) return [];
    return [{
      type: "line",
      id: source.id,
      start: endpoints[0]!,
      end: endpoints[1]!,
      color,
      strokeWidthPx,
      opacity,
      arrow: false,
      ...(lineStyle ? { lineStyle } : {}),
    }];
  }

  // Arrow heads and transformed rect/ellipse centerlines are already stored
  // as exact canonical segments. /Line arrow endings and axis-aligned
  // /Square or /Circle would change those pixels, so preserve them as /Ink.
  const paths = source.stroke.geometry.segments
    .map((segment) => toPctPoints(segment))
    .filter((segment) => segment.length >= 2);
  if (paths.length === 0) return [];
  return [{
    type: "ink",
    id: source.id,
    paths,
    color,
    strokeWidthPx,
    opacity,
    ...(lineStyle ? { lineStyle } : {}),
  }];
}

/**
 * Map one confirmed stored annotation into native export objects.
 */
export function mapSourceAnnotation(
  source: ExportSourceAnnotation,
): ExportAnnotation[] {
  const stroke = source.stroke;
  if (!stroke || typeof stroke !== "object") {
    throw new UnsupportedPdfExportError("An annotation has unsupported geometry.");
  }

  if(stroke.pageScale)return [];
  if(stroke.shape&&(stroke.measure||stroke.lineStyle==="cloud"||Object.keys(stroke.shape).length>1||stroke.shape.kind==="polygon"||stroke.shape.kind==="polyline"))return [{type:"shape",id:source.id,stroke}];
  if (stroke.textMarkup) return [{type:"text-markup",id:source.id,...stroke.textMarkup,color:stroke.color,opacity:stroke.opacity}];

  if (stroke.text && stroke.geometry.type === "centerline") {
    const points = stroke.geometry.segments[0] ?? [];
    const xs = points.map((point) => point.xPct);
    const ys = points.map((point) => point.yPct);
    if (xs.length === 0 || ys.length === 0) {
      throw new UnsupportedPdfExportError("A text annotation has unsupported geometry.");
    }
    const leftPct = Math.min(...xs);
    const topPct = Math.min(...ys);
    return [{
      type: "text",
      id: source.id,
      leftPct,
      topPct,
      widthPct: Math.max(...xs) - leftPct,
      heightPct: Math.max(...ys) - topPct,
      value: stroke.text.value,
      fontSizePx: stroke.text.fontSizePx,
      color: stroke.color,
      opacity: stroke.opacity,
      callout: stroke.text.kind === "callout",
      corners: toPctPoints(points.slice(0, 4)),
      ...(stroke.geometry.segments[1] ? { leader: toPctPoints(stroke.geometry.segments[1]) } : {}),
      ...(stroke.text.format ? { format: stroke.text.format } : {}),
      ...(stroke.lineStyle ? { lineStyle: stroke.lineStyle } : {}),
    }];
  }

  // 1) Shape marker wins.
  const shapeKind = stroke.shape?.kind;
  if (shapeKind) {
    const mapped = mapShape(source, shapeKind);
    if (mapped.length === 0) {
      throw new UnsupportedPdfExportError("An annotation has unsupported geometry.");
    }
    return mapped;
  }

  // 2) Post-erase outline → filled polygon.
  if (stroke.geometry.type === "outline") {
    const mapped: ExportAnnotation[] = [];
    for (const [polygonIndex, polygon] of stroke.geometry.polygons.entries()) {
      if (polygon.length > 1) {
        throw new UnsupportedPdfExportError(
          "This PDF contains an erased annotation with a hole, which cannot be exported safely yet.",
        );
      }
      const outer = toPctPoints(polygon[0] ?? []);
      if (outer.length >= 3) {
        mapped.push({
        type: "polygon",
        id: polygonIndex === 0 ? source.id : `${source.id}:outline:${polygonIndex}`,
        rings: [outer],
        color: stroke.color,
        fill: stroke.color,
        strokeWidthPx: stroke.widthPx,
        opacity: stroke.opacity,
        });
      }
    }
    if (mapped.length === 0) {
      throw new UnsupportedPdfExportError("An annotation has unsupported geometry.");
    }
    return mapped;
  }

  // 3) Freehand ink (pen or highlighter).
  const paths = stroke.geometry.segments
    .map((segment) => toPctPoints(segment))
    .filter((segment) => segment.length >= 2);
  if (paths.length === 0) {
    throw new UnsupportedPdfExportError("An annotation has unsupported geometry.");
  }
  return [{
    type: "ink",
    id: source.id,
    paths,
    color: stroke.color,
    strokeWidthPx: stroke.widthPx,
    opacity: stroke.opacity,
  }];
}

/** Map every confirmed row; unsupported geometry fails the whole export. */
export function mapSourceAnnotations(
  sources: ReadonlyArray<ExportSourceAnnotation>,
): ExportAnnotation[] {
  const out: ExportAnnotation[] = [];
  const pageScale=sources.find(source=>source.stroke.pageScale)?.stroke.pageScale;
  const ordered = sources.map((source,index)=>({source,rank:source.stroke.order??index*1024})).sort((a,b)=>a.rank-b.rank);
  for (const {source} of ordered) {
    out.push(...mapSourceAnnotation(pageScale&&source.stroke.measure?{...source,stroke:{...source.stroke,measure:{...source.stroke.measure,scale:pageScale}}}:source).map(annotation=>({...annotation,stackOrder:source.stroke.stackOrder??1_000_000+(source.stroke.order??sources.indexOf(source)*1024)})));
  }
  return out;
}
