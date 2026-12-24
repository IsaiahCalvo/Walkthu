import { snapRotationDegrees } from "./selection/rotation";
import { isRightAngle } from "./selection/group-transform";
import type { PickBox } from "./selection/pick-move";
import type { StrokeTransform } from "./selection/stroke-selection-model";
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

const GEOMETRY_EPSILON = 0.000001;

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

export function normalizedRotation(value: number): number {
  const finite = finiteOr(value, 0);
  return ((finite % 360) + 360) % 360;
}

export function rotatedImportedAnnotationCorners(
  annotation: Pick<
    PdfImportedAnnotation,
    "left" | "top" | "width" | "height" | "rotation"
  >,
) {
  const centerX = annotation.left + annotation.width / 2;
  const centerY = annotation.top + annotation.height / 2;
  const radians = (normalizedRotation(annotation.rotation) * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return [
    [-annotation.width / 2, -annotation.height / 2],
    [annotation.width / 2, -annotation.height / 2],
    [annotation.width / 2, annotation.height / 2],
    [-annotation.width / 2, annotation.height / 2],
  ].map(([x, y]) => ({
    x: centerX + x! * cos - y! * sin,
    y: centerY + x! * sin + y! * cos,
  }));
}

export function clampImportedAnnotationToPage(
  annotation: PdfImportedAnnotation,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  if (
    !Number.isFinite(pageWidth) ||
    pageWidth <= 0 ||
    !Number.isFinite(pageHeight) ||
    pageHeight <= 0
  ) {
    return annotation;
  }
  const rotation = normalizedRotation(annotation.rotation);
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  let width = clamp(
    finiteOr(annotation.width, MIN_IMPORTED_ANNOTATION_SIZE),
    GEOMETRY_EPSILON,
    pageWidth,
  );
  let height = clamp(
    finiteOr(annotation.height, MIN_IMPORTED_ANNOTATION_SIZE),
    GEOMETRY_EPSILON,
    pageHeight,
  );
  const requestedCenterX = finiteOr(annotation.left, 0) + width / 2;
  const requestedCenterY = finiteOr(annotation.top, 0) + height / 2;
  const extentX = () => (cos * width + sin * height) / 2;
  const extentY = () => (sin * width + cos * height) / 2;
  const fitScale = Math.min(
    1,
    extentX() > pageWidth / 2 ? pageWidth / 2 / extentX() : 1,
    extentY() > pageHeight / 2 ? pageHeight / 2 / extentY() : 1,
  );
  width = Math.max(width * fitScale, GEOMETRY_EPSILON);
  height = Math.max(height * fitScale, GEOMETRY_EPSILON);
  const halfExtentX = Math.max(extentX(), width / 2);
  const halfExtentY = Math.max(extentY(), height / 2);
  const centerX = clamp(
    requestedCenterX,
    halfExtentX,
    pageWidth - halfExtentX,
  );
  const centerY = clamp(
    requestedCenterY,
    halfExtentY,
    pageHeight - halfExtentY,
  );
  return {
    ...annotation,
    left: centerX - width / 2,
    top: centerY - height / 2,
    width,
    height,
    rotation,
  };
}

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

export function importedAnnotationGeometryChanged(
  before: Pick<
    PdfImportedAnnotation,
    "left" | "top" | "width" | "height" | "rotation" | "hidden"
  >,
  after: Pick<
    PdfImportedAnnotation,
    "left" | "top" | "width" | "height" | "rotation" | "hidden"
  >,
): boolean {
  if (before.hidden !== after.hidden) return true;
  const geometryChanged = [
    after.left - before.left,
    after.top - before.top,
    after.width - before.width,
    after.height - before.height,
  ].some((delta) => Math.abs(delta) > GEOMETRY_EPSILON);
  if (geometryChanged) return true;
  const rotationDelta = Math.abs(
    ((((after.rotation - before.rotation) % 360) + 540) % 360) - 180,
  );
  return rotationDelta > GEOMETRY_EPSILON;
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
  pageWidth?: number,
  pageHeight?: number,
  shift = false,
  free = false,
): PdfImportedAnnotation {
  const nextAngle =
    startAnnotation.rotation +
    importedAnnotationAngleForPoint(point, startAnnotation) -
    startAngle;
  const rotated = {
    ...startAnnotation,
    rotation: normalizedRotation(snapRotationDegrees(nextAngle,shift,free)),
  };
  return pageWidth === undefined || pageHeight === undefined
    ? rotated
    : clampImportedAnnotationToPage(rotated, pageWidth, pageHeight);
}

export function movedImportedAnnotation(
  startAnnotation: PdfImportedAnnotation,
  dx: number,
  dy: number,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  return clampImportedAnnotationToPage({
    ...startAnnotation,
    left: startAnnotation.left + finiteOr(dx, 0),
    top: startAnnotation.top + finiteOr(dy, 0),
  }, pageWidth, pageHeight);
}

export function resizedImportedAnnotation(
  mode: Exclude<ImportedAnnotationDragMode, "move" | "rotate">,
  startAnnotation: PdfImportedAnnotation,
  dx: number,
  dy: number,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  const safeDx = finiteOr(dx, 0);
  const safeDy = finiteOr(dy, 0);
  const rotation = normalizedRotation(startAnnotation.rotation);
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
  const startCenterX = startAnnotation.left + startAnnotation.width / 2;
  const startCenterY = startAnnotation.top + startAnnotation.height / 2;

  function candidate(progress: number): PdfImportedAnnotation {
    let west = -startAnnotation.width / 2;
    let east = startAnnotation.width / 2;
    let north = -startAnnotation.height / 2;
    let south = startAnnotation.height / 2;
    if (startsWest) {
      west = Math.min(east - MIN_IMPORTED_ANNOTATION_SIZE, west + localDx * progress);
    }
    if (changesEast) {
      east = Math.max(west + MIN_IMPORTED_ANNOTATION_SIZE, east + localDx * progress);
    }
    if (startsNorth) {
      north = Math.min(
        south - MIN_IMPORTED_ANNOTATION_SIZE,
        north + localDy * progress,
      );
    }
    if (changesSouth) {
      south = Math.max(
        north + MIN_IMPORTED_ANNOTATION_SIZE,
        south + localDy * progress,
      );
    }
    const width = east - west;
    const height = south - north;
    const localCenterX = (west + east) / 2;
    const localCenterY = (north + south) / 2;
    const centerX =
      startCenterX + localCenterX * cos - localCenterY * sin;
    const centerY =
      startCenterY + localCenterX * sin + localCenterY * cos;
    return {
      ...startAnnotation,
      left: centerX - width / 2,
      top: centerY - height / 2,
      width,
      height,
      rotation,
    };
  }

  function fitsPage(annotation: PdfImportedAnnotation): boolean {
    return rotatedImportedAnnotationCorners(annotation).every(
      ({ x, y }) =>
        x >= 0 && x <= pageWidth && y >= 0 && y <= pageHeight,
    );
  }

  function cleanGeometry(annotation: PdfImportedAnnotation) {
    const clean = (value: number) => {
      const nearestInteger = Math.round(value);
      return rotation === 0 &&
        Math.abs(value - nearestInteger) <= GEOMETRY_EPSILON * 2
        ? nearestInteger
        : Math.round(value * 1_000_000_000) / 1_000_000_000;
    };
    return {
      ...annotation,
      left: clean(annotation.left),
      top: clean(annotation.top),
      width: clean(annotation.width),
      height: clean(annotation.height),
    };
  }

  const requested = candidate(1);
  if (fitsPage(requested)) return cleanGeometry(requested);
  if (!fitsPage(candidate(0))) {
    return cleanGeometry(
      clampImportedAnnotationToPage(requested, pageWidth, pageHeight),
    );
  }
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 40; iteration += 1) {
    const midpoint = (low + high) / 2;
    if (fitsPage(candidate(midpoint))) low = midpoint;
    else high = midpoint;
  }
  return cleanGeometry(candidate(low));
}

/** Marks that belong to the words under them: they pick and delete, and never move (Survey). */
export function isImportedTextMarkup(subtype: string): boolean {
  return /^(highlight|underline|strikeout|squiggly|redact)$/i.test(subtype);
}

/** Where a mark lies on its page, turned corners and all, in page fractions. */
export function importedAnnotationPickBox(
  annotation: PdfImportedAnnotation,
  pageWidth: number,
  pageHeight: number,
): PickBox {
  const corners = rotatedImportedAnnotationCorners(annotation);
  const xs = corners.map(({ x }) => x / pageWidth);
  const ys = corners.map(({ y }) => y / pageHeight);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

/** One mark after its group's frame was resized or turned, in page px; null when it would leave the page. */
export function framedImportedAnnotation(
  annotation: PdfImportedAnnotation,
  change: StrokeTransform,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation | null {
  if (change.kind === "move") return null;
  const center = {
    x: annotation.left + annotation.width / 2,
    y: annotation.top + annotation.height / 2,
  };
  let next: PdfImportedAnnotation;
  if (change.kind === "resize") {
    const { anchorX, anchorY, scaleX, scaleY } = change;
    // A PDF's own mark is drawn from its file and can't be mirrored.
    if (scaleX <= 0 || scaleY <= 0) return null;
    // A mark on its side grows in height when the frame grows in width.
    const sideways = isRightAngle(annotation.rotation) && Math.round(annotation.rotation / 90) % 2 !== 0;
    const width = Math.max(annotation.width * (sideways ? scaleY : scaleX), GEOMETRY_EPSILON);
    const height = Math.max(annotation.height * (sideways ? scaleX : scaleY), GEOMETRY_EPSILON);
    next = {
      ...annotation,
      left: anchorX + (center.x - anchorX) * scaleX - width / 2,
      top: anchorY + (center.y - anchorY) * scaleY - height / 2,
      width,
      height,
    };
  } else {
    const radians = (change.angleDeg * Math.PI) / 180;
    const x = center.x - change.cx;
    const y = center.y - change.cy;
    next = {
      ...annotation,
      left: change.cx + x * Math.cos(radians) - y * Math.sin(radians) - annotation.width / 2,
      top: change.cy + x * Math.sin(radians) + y * Math.cos(radians) - annotation.height / 2,
      rotation: normalizedRotation(annotation.rotation + change.angleDeg),
    };
  }
  const box = importedAnnotationPickBox(next, pageWidth, pageHeight);
  const edge = GEOMETRY_EPSILON;
  return box.left >= -edge && box.top >= -edge && box.right <= 1 + edge && box.bottom <= 1 + edge ? next : null;
}
