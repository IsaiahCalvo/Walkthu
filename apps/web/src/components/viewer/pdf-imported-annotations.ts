export type RawPdfAnnotation = {
  id?: string;
  subtype?: string;
  rect?: number[];
  titleObj?: { str?: string };
  contentsObj?: { str?: string };
  contents?: string;
  color?: Uint8ClampedArray | number[];
  borderStyle?: { width?: number };
  annotationFlags?: number;
  hasAppearance?: boolean;
  modificationDate?: string;
  inkLists?: unknown;
};

export type PdfViewportWithRect = {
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
  inkPaths?: Array<Array<{ x: number; y: number }>>;
  originalRect: number[];
  metadata: {
    title?: string;
    color?: string;
    borderWidth?: number;
    annotationFlags?: number;
    hasAppearance?: boolean;
    modificationDate?: string;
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
      if (!Array.isArray(path)) return [];
      const points: Array<{ x: number; y: number }> = [];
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
    })
    .filter((path) => path.length > 1);
  return paths.length ? paths : undefined;
}

export function mapPdfAnnotation(
  annotation: RawPdfAnnotation,
  index: number,
  source: PdfAnnotationViewportSource,
  pageKey: string,
  viewportScale: number,
): PdfImportedAnnotation | null {
  if (!annotation.rect || annotation.rect.length !== 4) return null;
  const viewport = source.getViewport({ scale: viewportScale });
  const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annotation.rect);
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  if (width <= 0 || height <= 0) return null;
  const subtype = annotation.subtype ?? "Annotation";
  const contents = annotationText(annotation);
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
    inkPaths: mapInkPaths(annotation, viewport, left, top),
    originalRect: [...annotation.rect],
    metadata: {
      title: annotation.titleObj?.str,
      color: annotationColor(annotation),
      borderWidth: annotation.borderStyle?.width,
      annotationFlags: annotation.annotationFlags,
      hasAppearance: annotation.hasAppearance,
      modificationDate: annotation.modificationDate,
    },
  };
}
