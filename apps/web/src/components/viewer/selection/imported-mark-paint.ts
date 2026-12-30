import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import type { ImportedPdfAnnotationStyle } from "@/lib/imported-pdf-annotation-edit-contract";
import {
  importedMarkShape,
  importedPathKind,
  keepsDrawing,
  NO_ENDS,
  stretchedMark,
  type MarkReading,
} from "@/lib/imported-mark-shape";
import { markPointsOnPage, placeMarkPoints, pointKind } from "@/lib/imported-mark-points";
import type { XY } from "@/lib/appearance-paths";
import { HATCH_LINE_WIDTH_PT } from "@/lib/markup-geometry/hatch";
import { cloudOutlineRing, hatchLinesInside } from "@/lib/markup-geometry/hatch-lines";
import { importedLineStyles, type ImportedLineStyle } from "@/lib/imported-shape-line-style";
import type { PdfImportedAnnotation } from "../pdf-imported-annotations";
import {
  paintKeys,
  rgbHex,
  type BoxPaint,
} from "../pdf-imported-shape-source-paint";
import { PT_PER_PAGE_PX } from "../markup-units";
import type { ImportedShapeTool } from "./selection-mode";
import type { QuickBarMark, QuickBarStylePatch } from "./selection-quick-bar";
import {
  cloudCommands,
  cloudFillCommands,
  cloudPathData,
  sampleCloudCommands,
} from "@/lib/markup-geometry/cloud";

const isBox = (annotation: Pick<PdfImportedAnnotation, "subtype">) =>
  /^(square|circle)$/i.test(annotation.subtype);
const hasEnds = (annotation: Pick<PdfImportedAnnotation, "subtype">) =>
  /^(line|polyline)$/i.test(annotation.subtype);

/** Can this mark be drawn again in another colour or line? */
export function supportsImportedPaint(annotation: PdfImportedAnnotation) {
  if (isBox(annotation)) return true;
  const kind = importedPathKind(annotation.subtype);
  if (!kind) return false;
  return Boolean(annotation.drawn || (kind !== "markup" && annotation.geometryPaths?.length));
}

/** The line styles this mark takes: Survey offers none for a pen mark or a mark on words. */
function lineStylesFor(annotation: PdfImportedAnnotation): readonly ImportedLineStyle[] {
  const kind = isBox(annotation) ? "box" : importedPathKind(annotation.subtype);
  if (kind === "ink" || kind === "markup") return [];
  return kind === "line" ? importedLineStyles.filter((style) => style !== "cloud") : importedLineStyles;
}

/** A box or a polygon: it holds a fill and a line pattern. */
export const importedFillable = (annotation: PdfImportedAnnotation) =>
  isBox(annotation) || importedPathKind(annotation.subtype) === "polygon";

export function hasImportedPaint(style?: ImportedPdfAnnotationStyle) {
  return Boolean(
    style &&
      [...paintKeys, "borderOpacity", "cloudIntensity", "arrowheadStyle", "startArrowheadStyle", "points", "hatch"].some(
        (key) => style[key as keyof ImportedPdfAnnotationStyle] !== undefined,
      ),
  );
}

export function resolveImportedPaint(
  annotation: PdfImportedAnnotation,
  original?: Partial<BoxPaint>,
): BoxPaint {
  const meta = annotation.metadata,
    style = annotation.style;
  const rgb = meta.color?.match(/[\d.]+/g);
  const fallback = meta.color?.startsWith("#")
    ? meta.color
    : rgb?.length === 3
      ? rgbHex(rgb.map(Number))
      : "#000000";
  // Some files paint a highlight solid and say only beside it how strong it is.
  // Survey goes by what is said, so words stay readable under a dark colour.
  const highlightOpacity =
    /^highlight$/i.test(annotation.subtype) && original?.opacity === 1 ? meta.opacity : undefined;
  return {
    color: style?.color ?? original?.color ?? fallback,
    widthPx:
      style?.widthPx ??
      original?.widthPx ??
      Math.min(200, (meta.borderWidth || 1) / PT_PER_PAGE_PX),
    opacity:
      style?.opacity ??
      style?.borderOpacity ??
      highlightOpacity ??
      original?.opacity ??
      (meta.borderWidth === 0 && isBox(annotation) ? 0 : (meta.opacity ?? 1)),
    fillColor: importedFillable(annotation)
      ? style?.fillColor ?? original?.fillColor ?? meta.fillColor ?? "none"
      : "none",
    fillOpacity:
      style?.fillOpacity ?? original?.fillOpacity ?? meta.opacity ?? 1,
    lineStyle:
      style?.lineStyle ?? original?.lineStyle ?? meta.lineStyle ?? "solid",
    ...(hasEnds(annotation)
      ? {
          ends: {
            start: style?.startArrowheadStyle ?? original?.ends?.start ?? "none",
            end: style?.arrowheadStyle ?? original?.ends?.end ?? "none",
          },
        }
      : {}),
  };
}

/** The resolved paint as an edit saves it. */
export function savedImportedPaint({ ends, ...paint }: BoxPaint): ImportedPdfAnnotationStyle {
  return ends
    ? { ...paint, startArrowheadStyle: ends.start, arrowheadStyle: ends.end }
    : paint;
}

const TOOLS: Record<string, ImportedShapeTool> = {
  square: "shape-rect",
  circle: "shape-ellipse",
  ink: "pen",
  line: "shape-line",
  polyline: "shape-polyline",
  polygon: "shape-polygon",
};

/** The tool whose row a picked PDF mark opens, or none. */
export const importedToolFor = (subtype: string): ImportedShapeTool | null => TOOLS[subtype.toLowerCase()] ?? null;

export function importedQuickBarMark(
  annotation: PdfImportedAnnotation,
  original?: Partial<BoxPaint>,
): QuickBarMark<ImportedLineStyle> | undefined {
  if (!supportsImportedPaint(annotation)) return undefined;
  const markup = importedPathKind(annotation.subtype) === "markup";
  return {
    ...resolveImportedPaint(annotation, original),
    tool: markup ? "pen" : TOOLS[annotation.subtype.toLowerCase()]!,
    fillable: importedFillable(annotation),
    lineStyles: lineStylesFor(annotation),
    ...(importedFillable(annotation) ? { hatch: annotation.style?.hatch ?? ("none" as const) } : {}),
    ...(markup ? { colourOnly: true } : {}),
    locked: Boolean(annotation.style?.locked),
  };
}

export function patchImportedPaint(
  annotation: PdfImportedAnnotation,
  original: Partial<BoxPaint> | undefined,
  patch: QuickBarStylePatch<ImportedLineStyle>,
) {
  const source = resolveImportedPaint(annotation, original);
  const markup = importedPathKind(annotation.subtype) === "markup";
  const takes = (key: (typeof paintKeys)[number]) => {
    if (key === "fillColor" || key === "fillOpacity") return importedFillable(annotation);
    if (key === "lineStyle") return Boolean(patch.lineStyle && lineStylesFor(annotation).includes(patch.lineStyle));
    return key !== "widthPx" || !markup;
  };
  const changes: Record<string, unknown> = Object.fromEntries(
    paintKeys
      .filter((key) => patch[key] !== undefined && patch[key] !== source[key] && takes(key))
      .map((key) => [key, patch[key]]),
  );
  if (source.ends) {
    const sides: Array<[string, ArrowheadStyle | undefined, ArrowheadStyle]> = [
      ["startArrowheadStyle", patch.startArrowhead, source.ends.start],
      ["arrowheadStyle", patch.endArrowhead, source.ends.end],
    ];
    for (const [key, next, now] of sides) if (next !== undefined && next !== now) changes[key] = next;
  }
  if (patch.hatch !== undefined && importedFillable(annotation) && patch.hatch !== (annotation.style?.hatch ?? "none")) {
    changes.hatch = patch.hatch;
  }
  if (!Object.keys(changes).length) return annotation;
  // Freeze the original stroke and fill on the first edit: PDF.js doesn't
  // expose all of /IC, /CA and the graphics state on its public annotation.
  return {
    ...annotation,
    style: { ...annotation.style, ...savedImportedPaint(source), ...changes },
  };
}

/** A loaded mark with what its own picture says of its path. */
export function withMarkReading(annotation: PdfImportedAnnotation, { paths, drawn }: MarkReading): PdfImportedAnnotation {
  if (!paths && !drawn) return annotation;
  return {
    ...annotation,
    ...(paths ? { geometryPaths: paths } : {}),
    // A pen that presses harder has no one width in its picture: the mark's own says it.
    ...(drawn ? { drawn: drawn.widthPt > 0 ? drawn : { ...drawn, widthPt: annotation.metadata.borderWidth || 1 } } : {}),
  };
}

/** The points a person can drag on a line, polyline or polygon, in page px. */
export function importedMarkPoints(annotation: PdfImportedAnnotation) {
  if (!supportsImportedPaint(annotation)) return null;
  return markPointsOnPage(annotation, stretchedMark(annotation).paths);
}

/** The mark with its points moved to these, or null when it would leave the page. */
export function withImportedMarkPoints(
  annotation: PdfImportedAnnotation,
  original: Partial<BoxPaint> | undefined,
  points: readonly XY[],
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation | null {
  const kind = pointKind(annotation.subtype);
  const placed = kind && placeMarkPoints(kind, points, pageWidth, pageHeight);
  if (!placed) return null;
  const { points: saved, ...box } = placed;
  return {
    ...annotation,
    ...box,
    style: { ...annotation.style, ...savedImportedPaint(resolveImportedPaint(annotation, original)), points: saved },
  };
}

export function importedPaintPaths(
  annotation: PdfImportedAnnotation,
  paint: BoxPaint,
) {
  const w = annotation.width,
    h = annotation.height,
    scale = annotation.metadata.viewportScale ?? 1;
  const strokeWidth = paint.widthPx * PT_PER_PAGE_PX * scale;
  const geometry = stretchedMark(annotation);
  const hatched = (ring: readonly XY[] | undefined, crowns: ReturnType<typeof cloudCommands> = null) => ({
    hatch: importedFillable(annotation) && ring
      ? hatchLinesInside(
          (crowns ? cloudOutlineRing(crowns) : ring).map(({ x, y }) => ({ x: x / scale, y: y / scale })),
          annotation.style?.hatch,
          { border: paint.widthPx * PT_PER_PAGE_PX, cloud: crowns !== null },
        )
          .map(([a, b]) => `M ${a.x * scale},${a.y * scale} L ${b.x * scale},${b.y * scale}`)
          .join(" ")
      : "",
    hatchWidth: HATCH_LINE_WIDTH_PT * scale,
  });
  if (geometry.kind) {
    const look = {
      widthPt: paint.widthPx * PT_PER_PAGE_PX,
      lineStyle: paint.lineStyle,
      ends: paint.ends ?? NO_ENDS,
      cloudIntensity: annotation.style?.cloudIntensity,
    };
    const shape = importedMarkShape({
      ...geometry,
      kind: geometry.kind,
      drawn:
        geometry.kind === "markup" || keepsDrawing(geometry.drawn, look) ? geometry.drawn : undefined,
      width: strokeWidth,
      lineStyle: look.lineStyle,
      ends: look.ends,
      cloudIntensity: look.cloudIntensity,
      unitScale: scale,
    });
    return {
      strokeWidth,
      outline: cloudPathData(shape.line),
      fill: cloudPathData(shape.region),
      heads: cloudPathData(shape.heads),
      solid: cloudPathData(shape.solid),
      hitPaths: shape.hitPaths,
      ...hatched(geometry.paths[0], look.lineStyle === "cloud" ? shape.line : null),
    };
  }
  const inset = Math.min(strokeWidth / 2, w / 2, h / 2);
  const x = w - inset,
    y = h - inset;
  const ellipse = annotation.subtype.toLowerCase() === "circle";
  const ring = ellipse
    ? Array.from({ length: 49 }, (_, i) => ({
        x: w / 2 + (w / 2 - inset) * Math.cos((i * Math.PI) / 24),
        y: h / 2 + (h / 2 - inset) * Math.sin((i * Math.PI) / 24),
      }))
    : [
        { x: inset, y: inset },
        { x, y: inset },
        { x, y },
        { x: inset, y },
        { x: inset, y: inset },
      ];
  const outline =
    paint.lineStyle === "cloud"
      ? cloudCommands(
          ellipse ? "ellipse" : "rect",
          ring,
          annotation.style?.cloudIntensity ?? 2,
          strokeWidth,
          scale,
        )
      : null;
  const fill = outline
    ? cloudFillCommands(
        ellipse ? "ellipse" : "rect",
        ring,
        annotation.style?.cloudIntensity ?? 2,
        strokeWidth,
        scale,
      )
    : null;
  const simple = ellipse
    ? `M ${inset},${h / 2} a ${w / 2 - inset},${h / 2 - inset} 0 1 0 ${w - 2 * inset},0 a ${w / 2 - inset},${h / 2 - inset} 0 1 0 ${-(w - 2 * inset)},0 Z`
    : `M ${inset},${inset} H ${x} V ${y} H ${inset} Z`;
  return {
    strokeWidth,
    outline: outline ? cloudPathData(outline) : simple,
    fill: fill ? cloudPathData(fill) : simple,
    heads: "",
    solid: "",
    hitPaths: outline ? sampleCloudCommands(outline) : [ring],
    ...hatched(ring, outline),
  };
}
