// Each adapter converts one normalized annotation into exactly one native PDF
// annotation object. Returning null rejects unsupported or degenerate geometry.

import { PDFName } from "pdf-lib";
import type { PDFDocument, PDFPage, PDFRef } from "pdf-lib";
import {
  pctPointToPdfPoint,
  pctRectToPdfRect,
  type MediaBoxSize,
  type PageRotation,
} from "./coordinate-space";
import type {
  ExportAnnotation,
  ExportCircle,
  ExportHighlight,
  ExportInk,
  ExportLine,
  ExportPolygon,
  ExportSquare,
} from "./export-annotation";
import {
  annotationName,
  attachAnnotationToPage,
  borderArray,
  cssPixelsToPdfPoints,
  cssColorToRgbTriplet,
  pdfString,
  registerAnnotationDict,
} from "./pdf-export-shared";

/** Page context handed to every adapter. */
export type AdapterContext = {
  pdfDoc: PDFDocument;
  page: PDFPage;
  media: MediaBoxSize;
  rotation: PageRotation;
};

type Adapter<T extends ExportAnnotation> = (
  annotation: T,
  context: AdapterContext,
) => PDFRef | null;

function boundsFromPdfPoints(points: { x: number; y: number }[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

// --- Ink ---------------------------------------------------------------------
// Freehand ink → /Ink with an InkList (array of [x,y,x,y,...] sub-paths).
export const adaptInk: Adapter<ExportInk> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page } = ctx;
  const inkList: number[][] = [];
  const bboxPoints: { x: number; y: number }[] = [];
  for (const path of annotation.paths) {
    if (!Array.isArray(path) || path.length === 0) continue;
    const flat: number[] = [];
    for (const pct of path) {
      const p = pctPointToPdfPoint(pct, media, rotation);
      flat.push(p.x, p.y);
      bboxPoints.push(p);
    }
    if (flat.length >= 2) inkList.push(flat);
  }
  if (inkList.length === 0) return null;

  const { minX, minY, maxX, maxY } = boundsFromPdfPoints(bboxPoints);
  const dict = {
    Type: "Annot",
    Subtype: "Ink",
    Rect: [minX, minY, maxX, maxY],
    InkList: inkList,
    C: cssColorToRgbTriplet(annotation.color),
    Border: borderArray(cssPixelsToPdfPoints(annotation.strokeWidthPx)),
    CA: clampOpacity(annotation.opacity),
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
  };
  return registerAnnotationDict(pdfDoc, dict);
};

// --- Polygon (post-erase outline) -------------------------------------------
// Hole-bearing outlines are rejected during mapping rather than silently
// flattening their geometry into a visually incorrect polygon.
export const adaptPolygon: Adapter<ExportPolygon> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page } = ctx;
  const outer = annotation.rings[0];
  if (!Array.isArray(outer) || outer.length < 3) return null;

  const vertices: number[] = [];
  const bboxPoints: { x: number; y: number }[] = [];
  for (const pct of outer) {
    const p = pctPointToPdfPoint(pct, media, rotation);
    vertices.push(p.x, p.y);
    bboxPoints.push(p);
  }
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints(bboxPoints);

  const dict: Record<string, unknown> = {
    Type: "Annot",
    Subtype: "Polygon",
    Rect: [minX, minY, maxX, maxY],
    Vertices: vertices,
    C: cssColorToRgbTriplet(annotation.color),
    Border: borderArray(cssPixelsToPdfPoints(annotation.strokeWidthPx)),
    CA: clampOpacity(annotation.opacity),
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
  };
  if (annotation.fill) dict.IC = cssColorToRgbTriplet(annotation.fill);
  return registerAnnotationDict(pdfDoc, dict);
};

// --- Square ------------------------------------------------------------------
export const adaptSquare: Adapter<ExportSquare> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page } = ctx;
  if (annotation.widthPct <= 0 || annotation.heightPct <= 0) return null;
  const rect = pctRectToPdfRect(annotation, media, rotation);

  const dict: Record<string, unknown> = {
    Type: "Annot",
    Subtype: "Square",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    C: cssColorToRgbTriplet(annotation.color),
    Border: borderArray(cssPixelsToPdfPoints(annotation.strokeWidthPx)),
    CA: clampOpacity(annotation.opacity),
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
  };
  if (annotation.fill) dict.IC = cssColorToRgbTriplet(annotation.fill);
  return registerAnnotationDict(pdfDoc, dict);
};

// --- Circle ------------------------------------------------------------------
export const adaptCircle: Adapter<ExportCircle> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page } = ctx;
  if (annotation.widthPct <= 0 || annotation.heightPct <= 0) return null;
  const rect = pctRectToPdfRect(annotation, media, rotation);

  const dict: Record<string, unknown> = {
    Type: "Annot",
    Subtype: "Circle",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    C: cssColorToRgbTriplet(annotation.color),
    Border: borderArray(cssPixelsToPdfPoints(annotation.strokeWidthPx)),
    CA: clampOpacity(annotation.opacity),
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
  };
  if (annotation.fill) dict.IC = cssColorToRgbTriplet(annotation.fill);
  return registerAnnotationDict(pdfDoc, dict);
};

// --- Line / Arrow ------------------------------------------------------------
// /Line with /L endpoints. /LE applies OpenArrow to the destination endpoint.
export const adaptLine: Adapter<ExportLine> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page } = ctx;
  const a = pctPointToPdfPoint(annotation.start, media, rotation);
  const b = pctPointToPdfPoint(annotation.end, media, rotation);
  if (a.x === b.x && a.y === b.y) return null;

  const { minX, minY, maxX, maxY } = boundsFromPdfPoints([a, b]);
  const dict: Record<string, unknown> = {
    Type: "Annot",
    Subtype: "Line",
    Rect: [minX, minY, maxX, maxY],
    L: [a.x, a.y, b.x, b.y],
    C: cssColorToRgbTriplet(annotation.color),
    Border: borderArray(cssPixelsToPdfPoints(annotation.strokeWidthPx)),
    CA: clampOpacity(annotation.opacity),
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
  };
  if (annotation.arrow) {
    dict.LE = [PDFName.of("None"), PDFName.of("OpenArrow")];
  }
  return registerAnnotationDict(pdfDoc, dict);
};

// --- Highlight ---------------------------------------------------------------
// /Highlight QuadPoints use TL, TR, BL, BR order.
export const adaptHighlight: Adapter<ExportHighlight> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page } = ctx;
  if (annotation.widthPct <= 0 || annotation.heightPct <= 0) return null;

  const tl = pctPointToPdfPoint(
    { xPct: annotation.leftPct, yPct: annotation.topPct },
    media,
    rotation,
  );
  const tr = pctPointToPdfPoint(
    { xPct: annotation.leftPct + annotation.widthPct, yPct: annotation.topPct },
    media,
    rotation,
  );
  const bl = pctPointToPdfPoint(
    { xPct: annotation.leftPct, yPct: annotation.topPct + annotation.heightPct },
    media,
    rotation,
  );
  const br = pctPointToPdfPoint(
    {
      xPct: annotation.leftPct + annotation.widthPct,
      yPct: annotation.topPct + annotation.heightPct,
    },
    media,
    rotation,
  );
  const quadPoints = [
    tl.x, tl.y,
    tr.x, tr.y,
    bl.x, bl.y,
    br.x, br.y,
  ];
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints([tl, tr, bl, br]);

  const dict = {
    Type: "Annot",
    Subtype: "Highlight",
    Rect: [minX, minY, maxX, maxY],
    QuadPoints: quadPoints,
    C: cssColorToRgbTriplet(annotation.color, "#FFFF00"),
    CA: clampOpacity(annotation.opacity),
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
  };
  return registerAnnotationDict(pdfDoc, dict);
};

function clampOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return 1;
  return Math.max(0, Math.min(1, opacity));
}

/** Resolve the adapter for a normalized annotation, or null if unsupported. */
export function writeAnnotation(
  annotation: ExportAnnotation,
  context: AdapterContext,
): PDFRef | null {
  switch (annotation.type) {
    case "ink":
      return adaptInk(annotation, context);
    case "polygon":
      return adaptPolygon(annotation, context);
    case "square":
      return adaptSquare(annotation, context);
    case "circle":
      return adaptCircle(annotation, context);
    case "line":
      return adaptLine(annotation, context);
    case "highlight":
      return adaptHighlight(annotation, context);
    default: {
      const _exhaustive: never = annotation;
      return _exhaustive;
    }
  }
}

/** Convenience used by the bake pipeline: write + attach to the page. */
export function writeAndAttach(
  annotation: ExportAnnotation,
  context: AdapterContext,
): boolean {
  const ref = writeAnnotation(annotation, context);
  if (!ref) return false;
  attachAnnotationToPage(context.pdfDoc, context.page, ref);
  return true;
}
