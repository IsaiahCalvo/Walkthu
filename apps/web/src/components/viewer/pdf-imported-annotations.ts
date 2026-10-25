export type RawPdfAnnotation = {
  id?: string;
  subtype?: string;
  quadPoints?: unknown;
  url?: string;
  unsafeUrl?: string;
  linkPageNumber?:number;
  dest?:unknown;
  rect?: number[];
  textFrame?:{bbox:number[];matrix:number[];insets:number[]};
  titleObj?: { str?: string };
  contentsObj?: { str?: string };
  contents?: string;
  color?: Uint8ClampedArray | number[];
  interiorColor?: Uint8ClampedArray | number[];
  borderStyle?: { width?: number };
  annotationFlags?: number;
  hasAppearance?: boolean;
  modificationDate?: string | null;
  inkLists?: unknown;
  vertices?: unknown;
};

export type PdfViewportWithRect = {
  rotation?:number;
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
  style?:import("@/lib/imported-pdf-annotation-edit-contract").ImportedPdfAnnotationStyle;
  copySourceId?:string;
  copyOrigin?:import("@/lib/imported-annotation-copy-origin").ImportedAnnotationCopyOrigin;
  sourcePageIndex?:number;
  sourceOpacity?:number;
  sourceMarkup?:import("./imported-text-markup").ImportedTextMarkup|null;
  sourceMarkupSize?:{width:number;height:number};
  sourceTextStyle?:import('@/lib/imported-pdf-annotation-edit-contract').ImportedPdfAnnotationStyle;
  sourceTextFrame?:{rotation:number;width:number;height:number;paintBounds:{left:number;top:number;width:number;height:number}};
  sourceText?:import("@/lib/imported-pdf-text-style").ImportedPdfTextStyle;
  sourceBox?: { left: number; top: number; width: number; height: number };
  editRevision?: number;
  inkPaths?: Array<Array<{ x: number; y: number }>>;
  geometryPaths?: Array<Array<{ x: number; y: number }>>;
  originalRect: number[];
  metadata: {
    title?: string;
    color?: string;
    fillColor?: string;
    borderWidth?: number;
    annotationFlags?: number;
    hasAppearance?: boolean;
    modificationDate?: string | null;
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
  const sourceTextFrame=annotation.subtype==='FreeText'?recoverImportedTextFrame(annotation.textFrame,viewportScale,viewport.rotation??0):undefined;
  const logical=sourceTextFrame?{left:left+(width-sourceTextFrame.width)/2,top:top+(height-sourceTextFrame.height)/2,width:sourceTextFrame.width,height:sourceTextFrame.height,rotation:sourceTextFrame.rotation,sourceTextFrame}:undefined;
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
    ...logical,
    sourceBox: { left, top, width, height },
    editRevision: 0,
    inkPaths,
    geometryPaths: inkPaths ?? vertexPaths,
    originalRect: [...annotation.rect],
    metadata: {
      title: annotation.titleObj?.str,
      color: annotationColor(annotation),
      ...(annotation.interiorColor?.length===3?{fillColor:`#${Array.from(annotation.interiorColor).map(c=>Math.round(c).toString(16).padStart(2,"0")).join("")}`}:{ }),
      borderWidth: annotation.borderStyle?.width,
      annotationFlags: annotation.annotationFlags,
      hasAppearance: annotation.hasAppearance,
      modificationDate: annotation.modificationDate,
    },
  };
}

/** Survey FreeText RD/BBox/Matrix recovery; callers supply only versioned wrapper metadata. */
export function recoverImportedTextFrame(frame:RawPdfAnnotation['textFrame'],scale:number,pageRotation=0):PdfImportedAnnotation['sourceTextFrame']{
 if(!frame)return undefined;
 const [a,b]=frame.matrix,boxWidth=(frame.bbox[2]!-frame.bbox[0]!)*scale,boxHeight=(frame.bbox[3]!-frame.bbox[1]!)*scale;
 const width=boxWidth-(frame.insets[0]!+frame.insets[2]!)*scale,height=boxHeight-(frame.insets[1]!+frame.insets[3]!)*scale;
 const rotation=((-Math.atan2(b!,a!)*180/Math.PI+pageRotation)%360+360)%360;
 if(width<=0||height<=0||![width,height,rotation].every(Number.isFinite))return undefined;
 return {rotation,width,height,paintBounds:{left:-frame.insets[0]!*scale/width,top:-frame.insets[3]!*scale/height,width:boxWidth/width,height:boxHeight/height}};
}
