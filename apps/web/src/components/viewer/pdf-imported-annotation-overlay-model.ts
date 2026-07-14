import {
  canRepaintImportedPdfAnnotation,
  type PdfImportedAnnotation,
} from "./pdf-imported-annotations";
import {
  clampImportedPdfAnnotationGeometry,
  normalizeImportedPdfAnnotationRotation,
} from "./pdf-imported-annotation-edits";

export const MIN_IMPORTED_ANNOTATION_SIZE = 6;
export const IMPORTED_ANNOTATION_HANDLE_SIZE = 9;

export type ImportedAnnotationDragMode =
  | "move"
  | "resize-n"
  | "resize-ne"
  | "resize-e"
  | "resize-se"
  | "resize-s"
  | "resize-sw"
  | "resize-w"
  | "resize-nw"
  | "rotate";

export type ImportedAnnotationBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export function importedAnnotationEditSupport(subtype: string) {
  const normalized = subtype.toLowerCase();
  return {
    canMoveResize: true,
    canEditText:
      normalized === "freetext" ||
      normalized === "text" ||
      normalized === "popup" ||
      normalized === "stamp",
  };
}

export const canRepaintImportedAnnotation = canRepaintImportedPdfAnnotation;

export function scaledImportedAnnotationBox(
  annotation: Pick<PdfImportedAnnotation, "left" | "top" | "width" | "height">,
  userScale: number,
): ImportedAnnotationBox {
  const scale = Number.isFinite(userScale) && userScale > 0 ? userScale : 1;
  return {
    left: Math.max(finite(annotation.left, 0) * scale, 0),
    top: Math.max(finite(annotation.top, 0) * scale, 0),
    width: Math.max(finite(annotation.width, 0) * scale, 4),
    height: Math.max(finite(annotation.height, 0) * scale, 4),
  };
}

export function importedAnnotationAngleForPoint(
  point: { x: number; y: number },
  annotation: Pick<PdfImportedAnnotation, "left" | "top" | "width" | "height">,
) {
  const centerX = finite(annotation.left, 0) + finite(annotation.width, 0) / 2;
  const centerY = finite(annotation.top, 0) + finite(annotation.height, 0) / 2;
  return (
    (Math.atan2(
      finite(point.y, centerY) - centerY,
      finite(point.x, centerX) - centerX,
    ) *
      180) /
    Math.PI
  );
}

export function rotatedImportedAnnotation(
  startAnnotation: PdfImportedAnnotation,
  startAngle: number,
  point: { x: number; y: number },
  pageWidth?: number,
  pageHeight?: number,
): PdfImportedAnnotation {
  const nextAngle =
    finite(startAnnotation.rotation, 0) +
    importedAnnotationAngleForPoint(point, startAnnotation) -
    finite(startAngle, 0);
  const rotated = {
    ...startAnnotation,
    rotation: normalizeImportedPdfAnnotationRotation(
      Math.round(nextAngle * 10) / 10,
    ),
  };
  return pageWidth !== undefined && pageHeight !== undefined
    ? clampImportedAnnotationToPage(rotated, pageWidth, pageHeight)
    : rotated;
}

export function movedImportedAnnotation(
  startAnnotation: PdfImportedAnnotation,
  dx: number,
  dy: number,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  const width = finite(startAnnotation.width, MIN_IMPORTED_ANNOTATION_SIZE);
  const height = finite(startAnnotation.height, MIN_IMPORTED_ANNOTATION_SIZE);
  const raw = {
    ...startAnnotation,
    left: finite(startAnnotation.left, 0) + finite(dx, 0),
    top: finite(startAnnotation.top, 0) + finite(dy, 0),
    width,
    height,
  };
  return clampImportedAnnotationToPage(raw, pageWidth, pageHeight);
}

export function resizedImportedAnnotation(
  mode: Exclude<ImportedAnnotationDragMode, "move" | "rotate">,
  startAnnotation: PdfImportedAnnotation,
  dx: number,
  dy: number,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  const startLeft = finite(startAnnotation.left, 0);
  const startTop = finite(startAnnotation.top, 0);
  const startWidth = Math.max(
    finite(startAnnotation.width, MIN_IMPORTED_ANNOTATION_SIZE),
    MIN_IMPORTED_ANNOTATION_SIZE,
  );
  const startHeight = Math.max(
    finite(startAnnotation.height, MIN_IMPORTED_ANNOTATION_SIZE),
    MIN_IMPORTED_ANNOTATION_SIZE,
  );
  const safeDx = finite(dx, 0);
  const safeDy = finite(dy, 0);
  const safePageWidth = positive(pageWidth, startLeft + startWidth);
  const safePageHeight = positive(pageHeight, startTop + startHeight);
  const rotation = normalizeImportedPdfAnnotationRotation(
    startAnnotation.rotation,
  );
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const localDx = safeDx * cos + safeDy * sin;
  const localDy = -safeDx * sin + safeDy * cos;
  const startsWest =
    mode === "resize-w" || mode === "resize-nw" || mode === "resize-sw";
  const startsNorth =
    mode === "resize-n" || mode === "resize-ne" || mode === "resize-nw";
  const changesEast =
    mode === "resize-e" || mode === "resize-ne" || mode === "resize-se";
  const changesSouth =
    mode === "resize-s" || mode === "resize-se" || mode === "resize-sw";
  if (rotation === 0) {
    const nextLeft = startsWest
      ? Math.max(
          0,
          Math.min(
            startLeft + startWidth - MIN_IMPORTED_ANNOTATION_SIZE,
            startLeft + safeDx,
          ),
        )
      : startLeft;
    const nextTop = startsNorth
      ? Math.max(
          0,
          Math.min(
            startTop + startHeight - MIN_IMPORTED_ANNOTATION_SIZE,
            startTop + safeDy,
          ),
        )
      : startTop;
    const nextEast = changesEast
      ? Math.min(safePageWidth, startLeft + startWidth + safeDx)
      : startLeft + startWidth;
    const nextSouth = changesSouth
      ? Math.min(safePageHeight, startTop + startHeight + safeDy)
      : startTop + startHeight;
    return clampImportedAnnotationToPage(
      {
        ...startAnnotation,
        left: nextLeft,
        top: nextTop,
        width: Math.max(MIN_IMPORTED_ANNOTATION_SIZE, nextEast - nextLeft),
        height: Math.max(MIN_IMPORTED_ANNOTATION_SIZE, nextSouth - nextTop),
      },
      safePageWidth,
      safePageHeight,
    );
  }
  let west = -startWidth / 2;
  let east = startWidth / 2;
  let north = -startHeight / 2;
  let south = startHeight / 2;
  if (startsWest) {
    west = Math.min(east - MIN_IMPORTED_ANNOTATION_SIZE, west + localDx);
  }
  if (changesEast) {
    east = Math.max(west + MIN_IMPORTED_ANNOTATION_SIZE, east + localDx);
  }
  if (startsNorth) {
    north = Math.min(south - MIN_IMPORTED_ANNOTATION_SIZE, north + localDy);
  }
  if (changesSouth) {
    south = Math.max(north + MIN_IMPORTED_ANNOTATION_SIZE, south + localDy);
  }
  const nextWidth = east - west;
  const nextHeight = south - north;
  const localCenterX = (west + east) / 2;
  const localCenterY = (north + south) / 2;
  const nextCenterX =
    startLeft + startWidth / 2 + localCenterX * cos - localCenterY * sin;
  const nextCenterY =
    startTop + startHeight / 2 + localCenterX * sin + localCenterY * cos;
  return clampImportedAnnotationToPage(
    {
      ...startAnnotation,
      left: nextCenterX - nextWidth / 2,
      top: nextCenterY - nextHeight / 2,
      width: nextWidth,
      height: nextHeight,
    },
    safePageWidth,
    safePageHeight,
  );
}

function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function positive(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : Math.max(fallback, 1);
}

export function clampImportedAnnotationToPage(
  annotation: PdfImportedAnnotation,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  const safePageWidth = positive(pageWidth, annotation.width);
  const safePageHeight = positive(pageHeight, annotation.height);
  const rotation = normalizeImportedPdfAnnotationRotation(annotation.rotation);
  const box = clampImportedPdfAnnotationGeometry(
    {
      leftPct: finite(annotation.left, 0) / safePageWidth,
      topPct: finite(annotation.top, 0) / safePageHeight,
      widthPct:
        Math.max(finite(annotation.width, MIN_IMPORTED_ANNOTATION_SIZE), 0) /
        safePageWidth,
      heightPct:
        Math.max(finite(annotation.height, MIN_IMPORTED_ANNOTATION_SIZE), 0) /
        safePageHeight,
    },
    rotation,
  );
  return {
    ...annotation,
    left: pixelRounded(box.leftPct * safePageWidth),
    top: pixelRounded(box.topPct * safePageHeight),
    width: pixelRounded(box.widthPct * safePageWidth),
    height: pixelRounded(box.heightPct * safePageHeight),
    rotation,
  };
}

function pixelRounded(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
