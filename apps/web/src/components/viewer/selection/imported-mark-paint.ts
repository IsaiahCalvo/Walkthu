import type { ImportedPdfAnnotationStyle } from "@/lib/imported-pdf-annotation-edit-contract";
import { importedLineStyles, type ImportedLineStyle } from "@/lib/imported-shape-line-style";
import type { PdfImportedAnnotation } from "../pdf-imported-annotations";
import {
  paintKeys,
  rgbHex,
  type BoxPaint,
} from "../pdf-imported-shape-source-paint";
import { PT_PER_PAGE_PX } from "../markup-units";
import type { QuickBarMark, QuickBarStylePatch } from "./selection-quick-bar";
import {
  cloudCommands,
  cloudFillCommands,
  cloudPathData,
  sampleCloudCommands,
} from "@/lib/markup-geometry/cloud";

export function supportsImportedPaint(annotation: PdfImportedAnnotation) {
  return /^(square|circle)$/i.test(annotation.subtype);
}

export function hasImportedPaint(style?: ImportedPdfAnnotationStyle) {
  return Boolean(
    style &&
      [...paintKeys, "borderOpacity", "cloudIntensity"].some(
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
  return {
    color: style?.color ?? original?.color ?? fallback,
    widthPx:
      style?.widthPx ??
      original?.widthPx ??
      Math.min(200, (meta.borderWidth || 1) / PT_PER_PAGE_PX),
    opacity:
      style?.opacity ??
      style?.borderOpacity ??
      original?.opacity ??
      (meta.borderWidth === 0 ? 0 : (meta.opacity ?? 1)),
    fillColor:
      style?.fillColor ?? original?.fillColor ?? meta.fillColor ?? "none",
    fillOpacity:
      style?.fillOpacity ?? original?.fillOpacity ?? meta.opacity ?? 1,
    lineStyle:
      style?.lineStyle ?? original?.lineStyle ?? meta.lineStyle ?? "solid",
  };
}

export function importedQuickBarMark(
  annotation: PdfImportedAnnotation,
  original?: Partial<BoxPaint>,
): QuickBarMark<ImportedLineStyle> | undefined {
  if (!supportsImportedPaint(annotation)) return undefined;
  return {
    ...resolveImportedPaint(annotation, original),
    tool:
      annotation.subtype.toLowerCase() === "circle"
        ? "shape-ellipse"
        : "shape-rect",
    fillable: true,
    lineStyles: importedLineStyles,
    locked: Boolean(annotation.style?.locked),
  };
}

export function patchImportedPaint(
  annotation: PdfImportedAnnotation,
  original: Partial<BoxPaint> | undefined,
  patch: QuickBarStylePatch<ImportedLineStyle>,
) {
  const source = resolveImportedPaint(annotation, original);
  const changes = Object.fromEntries(
    paintKeys
      .filter((key) => patch[key] !== undefined && patch[key] !== source[key])
      .map((key) => [key, patch[key]]),
  );
  if (!Object.keys(changes).length) return annotation;
  // Freeze the original stroke and fill on the first edit: PDF.js doesn't
  // expose all of /IC, /CA and the graphics state on its public annotation.
  return {
    ...annotation,
    style: { ...annotation.style, ...source, ...changes },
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
    hitPaths: outline ? sampleCloudCommands(outline) : [ring],
  };
}
