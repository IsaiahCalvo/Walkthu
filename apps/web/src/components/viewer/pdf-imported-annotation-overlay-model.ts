import type { PdfImportedAnnotation } from "./pdf-imported-annotations";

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

export function scaledImportedAnnotationBox(
  annotation: Pick<PdfImportedAnnotation, "left" | "top" | "width" | "height">,
  userScale: number,
): ImportedAnnotationBox {
  return {
    left: Math.max(annotation.left * userScale, 0),
    top: Math.max(annotation.top * userScale, 0),
    width: Math.max(annotation.width * userScale, 4),
    height: Math.max(annotation.height * userScale, 4),
  };
}

export function importedAnnotationAngleForPoint(
  point: { x: number; y: number },
  annotation: Pick<PdfImportedAnnotation, "left" | "top" | "width" | "height">,
) {
  const centerX = annotation.left + annotation.width / 2;
  const centerY = annotation.top + annotation.height / 2;
  return (Math.atan2(point.y - centerY, point.x - centerX) * 180) / Math.PI;
}

export function rotatedImportedAnnotation(
  startAnnotation: PdfImportedAnnotation,
  startAngle: number,
  point: { x: number; y: number },
): PdfImportedAnnotation {
  const nextAngle =
    startAnnotation.rotation +
    importedAnnotationAngleForPoint(point, startAnnotation) -
    startAngle;
  return {
    ...startAnnotation,
    rotation: Math.round(nextAngle * 10) / 10,
  };
}

export function movedImportedAnnotation(
  startAnnotation: PdfImportedAnnotation,
  dx: number,
  dy: number,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  return {
    ...startAnnotation,
    left: Math.max(
      0,
      Math.min(pageWidth - startAnnotation.width, startAnnotation.left + dx),
    ),
    top: Math.max(
      0,
      Math.min(pageHeight - startAnnotation.height, startAnnotation.top + dy),
    ),
  };
}

export function resizedImportedAnnotation(
  mode: Exclude<ImportedAnnotationDragMode, "move" | "rotate">,
  startAnnotation: PdfImportedAnnotation,
  dx: number,
  dy: number,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  const startsWest =
    mode === "resize-w" || mode === "resize-nw" || mode === "resize-sw";
  const startsNorth =
    mode === "resize-n" || mode === "resize-ne" || mode === "resize-nw";
  const changesEast =
    mode === "resize-e" || mode === "resize-ne" || mode === "resize-se";
  const changesSouth =
    mode === "resize-s" || mode === "resize-se" || mode === "resize-sw";
  const nextLeft = startsWest
    ? Math.max(
        0,
        Math.min(
          startAnnotation.left +
            startAnnotation.width -
            MIN_IMPORTED_ANNOTATION_SIZE,
          startAnnotation.left + dx,
        ),
      )
    : startAnnotation.left;
  const nextTop = startsNorth
    ? Math.max(
        0,
        Math.min(
          startAnnotation.top +
            startAnnotation.height -
            MIN_IMPORTED_ANNOTATION_SIZE,
          startAnnotation.top + dy,
        ),
      )
    : startAnnotation.top;
  const east = changesEast
    ? Math.min(pageWidth, startAnnotation.left + startAnnotation.width + dx)
    : startAnnotation.left + startAnnotation.width;
  const south = changesSouth
    ? Math.min(pageHeight, startAnnotation.top + startAnnotation.height + dy)
    : startAnnotation.top + startAnnotation.height;
  return {
    ...startAnnotation,
    left: nextLeft,
    top: nextTop,
    width: Math.max(MIN_IMPORTED_ANNOTATION_SIZE, east - nextLeft),
    height: Math.max(MIN_IMPORTED_ANNOTATION_SIZE, south - nextTop),
  };
}
