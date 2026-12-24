import { importedStyleForDash, type ImportedLineStyle } from "@/lib/imported-shape-line-style";
import { rgbHex } from "./pdf-imported-shape-source-paint";
import type { ImportedShapeFrame } from "@/lib/imported-shape-frame";
import { importedPathKind, type DrawnMark } from "@/lib/imported-mark-shape";

export type RawPdfAnnotation = {
  id?: string;
  subtype?: string;
  readOnly?: boolean;
  fieldName?: string;
  alternativeText?: string;
  rect?: number[];
  titleObj?: { str?: string };
  contentsObj?: { str?: string };
  contents?: string;
  color?: Uint8ClampedArray | number[];
  interiorColor?: Uint8ClampedArray | number[];
  opacity?: number;
  borderStyle?: { width?: number; style?: number; dashArray?: number[] };
  annotationFlags?: number;
  hasAppearance?: boolean;
  modificationDate?: string;
  creationDate?: string | null;
  inkLists?: unknown;
  vertices?: unknown;
  lineCoordinates?: unknown;
  lineEndings?: unknown;
};

export const PDF_FORM_NOTICE = "PDF form fields are read-only in Walkthru.";

// Walkthru exports the source form unchanged. Do not let a keyboard user
// enter answers in PDF.js that would disappear on export or reload.
export function asReadOnlyPdfWidget(annotation: RawPdfAnnotation): RawPdfAnnotation {
  if (annotation.subtype !== "Widget") return annotation;
  const name = annotation.alternativeText || annotation.fieldName;
  return {
    ...annotation, readOnly: true,
    alternativeText: name ? `${name} · ${PDF_FORM_NOTICE}` : PDF_FORM_NOTICE,
  };
}

export type PdfViewportWithRect = {
  width?: number;
  height?: number;
  convertToViewportRectangle: (rect: number[]) => number[];
  convertToViewportPoint?: (x: number, y: number) => number[];
};

export type PdfAnnotationViewportSource = {
  getViewport: (params: { scale: number }) => PdfViewportWithRect;
};

export type PdfImportedAnnotation = {
  id: string;
  subtype: string;
  label: string;
  contents: string;
  left: number;
  top: number;
  width: number;
  height: number;
  rotation: number;
  hidden?: boolean;
  copySourceId?: string;
  copyOrigin?: import("@/lib/imported-copy-origin").ImportedCopyOrigin;
  style?: import("@/lib/imported-pdf-annotation-edit-contract").ImportedPdfAnnotationStyle;
  sourceFrame?: ImportedShapeFrame;
  sourceBox?: { left: number; top: number; width: number; height: number };
  editRevision?: number;
  inkPaths?: Array<Array<{ x: number; y: number }>>;
  geometryPaths?: Array<Array<{ x: number; y: number }>>;
  /** Its own picture, in the sourceBox's units (imported-mark-shape.ts). */
  drawn?: DrawnMark;
  /** Two corners of a Line. PDF.js doesn't say which way it runs. */
  lineCorners?: [{ x: number; y: number }, { x: number; y: number }];
  originalRect: number[];
  metadata: {
    title?: string;
    color?: string;
    borderWidth?: number;
    annotationFlags?: number;
    hasAppearance?: boolean;
    hasInteriorColor?: boolean;
    fillColor?: string;
    viewportScale?: number;
    opacity?: number;
    lineStyle?: ImportedLineStyle;
    /** The PDF's names for a line's two ends. */
    lineEndings?: string[];
    modificationDate?: string;
    creationDate?: string;
  };
};

export function annotationText(annotation: RawPdfAnnotation): string {
  return (
    annotation.contentsObj?.str ??
    annotation.titleObj?.str ??
    annotation.contents ??
    annotation.subtype ??
    "PDF annotation"
  );
}

export function annotationColor(annotation: RawPdfAnnotation): string | undefined {
  const color = annotation.color;
  if (!color || color.length < 3) return undefined;
  const [r, g, b] = Array.from(color).map((value) =>
    Math.max(0, Math.min(255, Math.round(value))),
  );
  return `rgb(${r}, ${g}, ${b})`;
}

function isPointLike(value: unknown): value is { x: number; y: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    "y" in value &&
    typeof (value as { x?: unknown }).x === "number" &&
    typeof (value as { y?: unknown }).y === "number"
  );
}

export function mapInkPaths(
  annotation: RawPdfAnnotation,
  viewport: PdfViewportWithRect,
  left: number,
  top: number,
): Array<Array<{ x: number; y: number }>> | undefined {
  if (!Array.isArray(annotation.inkLists)) return undefined;
  const paths = annotation.inkLists
    .map((path) => {
      const points: Array<{ x: number; y: number }> = [];
      if (Array.isArray(path) && !path.every((point) => typeof point === "number")) {
        for (const point of path) {
          let x: number | null = null;
          let y: number | null = null;
          if (isPointLike(point)) {
            x = point.x;
            y = point.y;
          } else if (
            Array.isArray(point) &&
            typeof point[0] === "number" &&
            typeof point[1] === "number"
          ) {
            x = point[0];
            y = point[1];
          }
          if (x === null || y === null) continue;
          const viewportPoint = viewport.convertToViewportPoint?.(x, y) ?? [x, y];
          points.push({
            x: viewportPoint[0] - left,
            y: viewportPoint[1] - top,
          });
        }
        return points;
      }

      const values = numericList(path);
      if (!values) return points;
      for (let index = 0; index + 1 < values.length; index += 2) {
        const x = values[index]!;
        const y = values[index + 1]!;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const viewportPoint = viewport.convertToViewportPoint?.(x, y) ?? [x, y];
        points.push({ x: viewportPoint[0] - left, y: viewportPoint[1] - top });
      }
      return points;
    })
    .filter((path) => path.length > 1);
  return paths.length ? paths : undefined;
}

function numericList(value: unknown): number[] | null {
  if (Array.isArray(value)) {
    const numbers = value.filter((item): item is number => typeof item === "number");
    return numbers.length === value.length ? numbers : null;
  }
  if (ArrayBuffer.isView(value) && "length" in value) {
    const list = value as unknown as ArrayLike<number>;
    return Array.from(list).filter(
      (item): item is number => typeof item === "number",
    );
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value)
      .map(([key, item]) => ({ key: Number(key), item }))
      .filter(
        (entry): entry is { key: number; item: number } =>
          Number.isInteger(entry.key) && typeof entry.item === "number",
      )
      .sort((a, b) => a.key - b.key);
    return entries.length > 0 ? entries.map((entry) => entry.item) : null;
  }
  return null;
}

export function mapVertexPath(
  annotation: RawPdfAnnotation,
  viewport: PdfViewportWithRect,
  left: number,
  top: number,
): Array<Array<{ x: number; y: number }>> | undefined {
  const values = numericList(annotation.vertices);
  if (!values || values.length < 4) return undefined;
  const points: Array<{ x: number; y: number }> = [];
  for (let index = 0; index + 1 < values.length; index += 2) {
    const x = values[index]!;
    const y = values[index + 1]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const viewportPoint = viewport.convertToViewportPoint?.(x, y) ?? [x, y];
    points.push({
      x: viewportPoint[0] - left,
      y: viewportPoint[1] - top,
    });
  }
  if (points.length < 2) return undefined;
  if (annotation.subtype?.toLowerCase() === "polygon") {
    const first = points[0]!;
    const last = points[points.length - 1]!;
    if (first.x !== last.x || first.y !== last.y) {
      points.push({ ...first });
    }
  }
  return [points];
}

/** The marks the app can lock, recolour and copy as shapes of its own. */
export const isEditableImportedMark = (subtype: string) =>
  /^(square|circle)$/i.test(subtype) || importedPathKind(subtype) !== null;

export function isLockedInPdf(subtype: string, flags: number | undefined) {
  return isEditableImportedMark(subtype) && Boolean((flags ?? 0) & 128);
}

export function mapPdfAnnotation(
  annotation: RawPdfAnnotation,
  index: number,
  source: PdfAnnotationViewportSource,
  pageKey: string,
  viewportScale: number,
): PdfImportedAnnotation | null {
  if (
    !annotation.rect ||
    annotation.rect.length !== 4 ||
    annotation.rect.some((value) => !Number.isFinite(value))
  ) {
    return null;
  }
  const viewport = source.getViewport({ scale: viewportScale });
  const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annotation.rect);
  if (![x1, y1, x2, y2].every((value) => Number.isFinite(value))) return null;
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  if (width <= 0 || height <= 0) return null;
  const subtype = annotation.subtype ?? "Annotation";
  const contents = annotationText(annotation);
  const inkPaths = mapInkPaths(annotation, viewport, left, top);
  const vertexPaths = mapVertexPath(annotation, viewport, left, top);
  const ends = numericList(annotation.lineCoordinates);
  const corner = (at: number) => {
    const point = viewport.convertToViewportPoint?.(ends![at]!, ends![at + 1]!) ?? [ends![at]!, ends![at + 1]!];
    return { x: point[0]! - left, y: point[1]! - top };
  };
  const lineEndings = Array.isArray(annotation.lineEndings)
    ? annotation.lineEndings.filter((name): name is string => typeof name === "string")
    : [];
  return {
    id: annotation.id ?? `${pageKey}:pdf-annotation:${index}`,
    subtype,
    label: contents,
    contents,
    left,
    top,
    width,
    height,
    rotation: 0,
    ...(isLockedInPdf(subtype, annotation.annotationFlags) ? { style: { locked: true } } : {}),
    sourceBox: { left, top, width, height },
    editRevision: 0,
    inkPaths,
    geometryPaths: inkPaths ?? vertexPaths,
    ...(subtype.toLowerCase() === "line" && ends?.length === 4 ? { lineCorners: [corner(0), corner(2)] as [{ x: number; y: number }, { x: number; y: number }] } : {}),
    originalRect: [...annotation.rect],
    metadata: {
      title: annotation.titleObj?.str,
      color: annotationColor(annotation),
      borderWidth: annotation.borderStyle?.width,
      annotationFlags: annotation.annotationFlags,
      hasAppearance: annotation.hasAppearance,
      ...(isEditableImportedMark(subtype) ? { viewportScale } : {}),
      ...(lineEndings.length === 2 ? { lineEndings } : {}),
      ...(annotation.opacity !== undefined ? {opacity:annotation.opacity} : {}),
      ...(annotation.borderStyle?.style===2 ? {lineStyle: importedStyleForDash(annotation.borderStyle.dashArray?.length ? annotation.borderStyle.dashArray : [3])} as const : {}),
      ...(annotation.interiorColor && annotation.interiorColor.length >= 3 ? {
        hasInteriorColor:true,fillColor: rgbHex(annotation.interiorColor)
      } : {}),
      modificationDate: annotation.modificationDate,
      ...(annotation.creationDate ? { creationDate: annotation.creationDate } : {}),
    },
  };
}
