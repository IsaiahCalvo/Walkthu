import type { PdfImportedAnnotation } from "./pdf-imported-annotations";

// Drag/resize/rotate math for imported annotations moved to the shared
// selection system (selection/selection-transform-math.ts +
// pdf-imported-annotation-edits.ts) so strokes and imported annotations use
// one transform engine. This module keeps only display-box scaling and
// subtype capability lookup.

export type ImportedAnnotationBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export function importedAnnotationEditSupport(subtype: string) {
  const normalized = subtype.toLowerCase();
  return {
    canEditText:
      normalized === "freetext" ||
      normalized === "text" ||
      normalized === "popup" ||
      normalized === "stamp",
  };
}

/**
 * True when the live SVG repaint can stand in for the annotation's baked
 * raster: real path geometry, or a box subtype whose primitive repaint
 * (rect / ellipse / translucent highlight / text contents) matches how PDF
 * viewers draw it. Appearance-stream subtypes without path geometry (Stamp
 * images, Squiggly/StrikeOut marks, …) would repaint as a generic rectangle,
 * so move/resize/rotate is disabled for them — masking their raster copy
 * would permanently destroy their appearance. Hide/delete stays allowed
 * everywhere (a mask over the original bounds is exact for hiding).
 */
export function canRepaintImportedAnnotation(
  annotation: Pick<
    PdfImportedAnnotation,
    "subtype" | "contents" | "geometryPaths" | "inkPaths"
  >,
): boolean {
  const paths = annotation.geometryPaths ?? annotation.inkPaths;
  if (paths && paths.length > 0) return true;
  const subtype = annotation.subtype.toLowerCase();
  if (
    subtype === "highlight" ||
    subtype === "square" ||
    subtype === "circle"
  ) {
    return true;
  }
  // FreeText repaints its text contents; without contents only a bare
  // rectangle would remain, so treat it as non-repaintable then.
  if (subtype === "freetext") return annotation.contents.length > 0;
  return false;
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
