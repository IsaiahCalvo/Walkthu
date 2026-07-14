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
  vertices?: unknown;
};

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
  sourceBox: { left: number; top: number; width: number; height: number };
  hidden?: boolean;
  editRevision: number;
  inkPaths?: Array<Array<{ x: number; y: number }>>;
  geometryPaths?: Array<Array<{ x: number; y: number }>>;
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

export function canRepaintImportedPdfAnnotation(
  annotation: Pick<
    PdfImportedAnnotation,
    "subtype" | "contents" | "geometryPaths" | "inkPaths"
  >,
): boolean {
  void annotation;
  // PDF.js can synthesize a fallback appearance after hasAppearance is set.
  // Repainting is unsafe until the base render can omit the source appearance.
  return false;
}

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
  if (!Array.from(color).slice(0, 3).every(Number.isFinite)) return undefined;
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

function mapViewportPoint(
  viewport: PdfViewportWithRect,
  x: number,
  y: number,
  left: number,
  top: number,
): { x: number; y: number } | null {
  const viewportPoint = viewport.convertToViewportPoint?.(x, y) ?? [x, y];
  if (
    viewportPoint.length < 2 ||
    !Number.isFinite(viewportPoint[0]) ||
    !Number.isFinite(viewportPoint[1])
  ) {
    return null;
  }
  const point = { x: viewportPoint[0] - left, y: viewportPoint[1] - top };
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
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
          if (
            x === null ||
            y === null ||
            !Number.isFinite(x) ||
            !Number.isFinite(y)
          ) {
            continue;
          }
          const mappedPoint = mapViewportPoint(viewport, x, y, left, top);
          if (mappedPoint) points.push(mappedPoint);
        }
        return points;
      }

      const values = numericList(path);
      if (!values) return points;
      for (let index = 0; index + 1 < values.length; index += 2) {
        const x = values[index]!;
        const y = values[index + 1]!;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const mappedPoint = mapViewportPoint(viewport, x, y, left, top);
        if (mappedPoint) points.push(mappedPoint);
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
    const mappedPoint = mapViewportPoint(viewport, x, y, left, top);
    if (mappedPoint) points.push(mappedPoint);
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
    !annotation.rect.every(Number.isFinite)
  ) {
    return null;
  }
  const viewport = source.getViewport({ scale: viewportScale });
  const viewportRect = viewport.convertToViewportRectangle(annotation.rect);
  if (viewportRect.length !== 4 || !viewportRect.every(Number.isFinite)) {
    return null;
  }
  const [x1, y1, x2, y2] = viewportRect;
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  if (
    ![left, top, width, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  const subtype = annotation.subtype ?? "Annotation";
  const contents = annotationText(annotation);
  const inkPaths = mapInkPaths(annotation, viewport, left, top);
  const vertexPaths = mapVertexPath(annotation, viewport, left, top);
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
    sourceBox: { left, top, width, height },
    editRevision: 0,
    inkPaths,
    geometryPaths: inkPaths ?? vertexPaths,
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
