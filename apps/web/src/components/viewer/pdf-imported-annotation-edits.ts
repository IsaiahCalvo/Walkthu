// Pure model for persisted imported-PDF-annotation edits.
//
// An "edit" is the full current geometry of one imported annotation —
// percent-of-page box + absolute rotation + hidden tombstone flag — keyed by
// the pdfjs annotation id (`sourceId`). Storing absolute geometry (not
// deltas) makes hydrate/apply idempotent and lets a failed save roll back by
// re-applying the previous edit.
//
// Shared by the client overlay AND the server action's validation, so it must
// stay framework-free (no "use client", no React).

import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  normalizeDegrees,
  rotatePointAround,
  transformedBBox,
  type BBox,
  type LiveTransform,
} from "./selection/selection-transform-math";

export type ImportedAnnotationEditBox = {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
};

export type ImportedAnnotationEdit = {
  /** pdfjs annotation id — stable per document across loads. */
  sourceId: string;
  box: ImportedAnnotationEditBox;
  /** Absolute rotation in degrees, normalized to [0, 360). */
  rotationDeg: number;
  /** Deletion tombstone: annotation is masked out and not rendered. */
  hidden: boolean;
};

export const IMPORTED_ANNOTATION_SOURCE_ID_MAX_LENGTH = 256;

/** Page-px tolerance below which geometry counts as unchanged. */
const GEOMETRY_EPSILON_PX = 0.05;
const ROTATION_EPSILON_DEG = 0.01;
/** Small slack so left+width === 1 survives float rounding. */
const PCT_SLACK = 0.0001;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** True when the annotation's live geometry differs from its loaded state. */
export function isImportedAnnotationEdited(
  annotation: PdfImportedAnnotation,
): boolean {
  if (annotation.hidden) return true;
  const rotation = normalizeDegrees(annotation.rotation);
  if (
    Math.min(rotation, 360 - rotation) > ROTATION_EPSILON_DEG
  ) {
    return true;
  }
  const { sourceBox } = annotation;
  return (
    Math.abs(annotation.left - sourceBox.left) > GEOMETRY_EPSILON_PX ||
    Math.abs(annotation.top - sourceBox.top) > GEOMETRY_EPSILON_PX ||
    Math.abs(annotation.width - sourceBox.width) > GEOMETRY_EPSILON_PX ||
    Math.abs(annotation.height - sourceBox.height) > GEOMETRY_EPSILON_PX
  );
}

/** Keep a page-px box inside the page: shift first, then shrink if needed. */
export function clampImportedBoxToPage(
  box: BBox,
  pageW: number,
  pageH: number,
): BBox {
  const width = Math.min(Math.max(box.width, 1), Math.max(pageW, 1));
  const height = Math.min(Math.max(box.height, 1), Math.max(pageH, 1));
  return {
    left: clamp(box.left, 0, Math.max(pageW - width, 0)),
    top: clamp(box.top, 0, Math.max(pageH - height, 0)),
    width,
    height,
  };
}

/** Build the percent-of-page edit for an explicit page-px geometry. */
export function importedAnnotationEditForGeometry({
  sourceId,
  box,
  rotationDeg,
  hidden,
  pageW,
  pageH,
}: {
  sourceId: string;
  box: BBox;
  rotationDeg: number;
  hidden: boolean;
  pageW: number;
  pageH: number;
}): ImportedAnnotationEdit {
  const safeW = pageW > 0 ? pageW : 1;
  const safeH = pageH > 0 ? pageH : 1;
  const clamped = clampImportedBoxToPage(box, safeW, safeH);
  return {
    sourceId,
    box: {
      leftPct: clamp(clamped.left / safeW, 0, 1),
      topPct: clamp(clamped.top / safeH, 0, 1),
      widthPct: clamp(clamped.width / safeW, PCT_SLACK, 1),
      heightPct: clamp(clamped.height / safeH, PCT_SLACK, 1),
    },
    rotationDeg: normalizeDegrees(rotationDeg),
    hidden,
  };
}

/** The annotation's CURRENT geometry as an edit (rollback snapshot). */
export function currentImportedAnnotationEdit(
  annotation: PdfImportedAnnotation,
  pageW: number,
  pageH: number,
): ImportedAnnotationEdit {
  return importedAnnotationEditForGeometry({
    sourceId: annotation.id,
    box: {
      left: annotation.left,
      top: annotation.top,
      width: annotation.width,
      height: annotation.height,
    },
    rotationDeg: annotation.rotation,
    hidden: Boolean(annotation.hidden),
    pageW,
    pageH,
  });
}

export function applyImportedAnnotationEdit(
  annotation: PdfImportedAnnotation,
  edit: ImportedAnnotationEdit,
  pageW: number,
  pageH: number,
): PdfImportedAnnotation {
  if (edit.sourceId !== annotation.id || pageW <= 0 || pageH <= 0) {
    return annotation;
  }
  return {
    ...annotation,
    left: edit.box.leftPct * pageW,
    top: edit.box.topPct * pageH,
    width: Math.max(edit.box.widthPct * pageW, 1),
    height: Math.max(edit.box.heightPct * pageH, 1),
    rotation: normalizeDegrees(edit.rotationDeg),
    hidden: edit.hidden,
  };
}

export function applyImportedAnnotationEdits(
  annotations: PdfImportedAnnotation[],
  edits: ImportedAnnotationEdit[],
  pageW: number,
  pageH: number,
): PdfImportedAnnotation[] {
  if (edits.length === 0 || pageW <= 0 || pageH <= 0) return annotations;
  const bySourceId = new Map(edits.map((edit) => [edit.sourceId, edit]));
  return annotations.map((annotation) => {
    const edit = bySourceId.get(annotation.id);
    return edit
      ? applyImportedAnnotationEdit(annotation, edit, pageW, pageH)
      : annotation;
  });
}

/**
 * Convert a live transform from the overlay's outer (userScale-multiplied)
 * coordinate space into natural page px. Scale factors and angles are
 * unit-free; only translations and pivot points divide out the zoom.
 */
export function liveTransformToPageSpace(
  transform: LiveTransform,
  userScale: number,
): LiveTransform {
  const s = userScale > 0 && Number.isFinite(userScale) ? userScale : 1;
  switch (transform.kind) {
    case "move":
      return { kind: "move", dx: transform.dx / s, dy: transform.dy / s };
    case "resize":
      return {
        ...transform,
        anchorX: transform.anchorX / s,
        anchorY: transform.anchorY / s,
        centerX: transform.centerX / s,
        centerY: transform.centerY / s,
      };
    case "rotate":
      return { ...transform, cx: transform.cx / s, cy: transform.cy / s };
  }
}

/**
 * Apply a natural-page-space live transform to one annotation's box+rotation.
 * Rotation moves the box center around the pivot and accumulates the angle;
 * the box itself stays axis-aligned (the renderer applies rotation as a CSS/
 * SVG rotate about the box center, same as the item wrapper).
 */
export function transformedImportedAnnotationGeometry(
  annotation: PdfImportedAnnotation,
  transform: LiveTransform,
): { box: BBox; rotationDeg: number } {
  const bbox: BBox = {
    left: annotation.left,
    top: annotation.top,
    width: annotation.width,
    height: annotation.height,
  };
  if (transform.kind === "rotate") {
    const center = rotatePointAround(
      { x: bbox.left + bbox.width / 2, y: bbox.top + bbox.height / 2 },
      transform.angleDeg,
      transform.cx,
      transform.cy,
    );
    return {
      box: {
        left: center.x - bbox.width / 2,
        top: center.y - bbox.height / 2,
        width: bbox.width,
        height: bbox.height,
      },
      rotationDeg: normalizeDegrees(annotation.rotation + transform.angleDeg),
    };
  }
  return {
    box: transformedBBox(bbox, transform),
    rotationDeg: normalizeDegrees(annotation.rotation),
  };
}

/**
 * Strict shape validation shared by the client and the server action.
 * Returns a human-readable reason, or null when valid.
 */
export function validateImportedAnnotationEdit(edit: unknown): string | null {
  if (!edit || typeof edit !== "object") return "Missing edit payload.";
  const candidate = edit as Partial<ImportedAnnotationEdit>;
  if (
    typeof candidate.sourceId !== "string" ||
    candidate.sourceId.length === 0 ||
    candidate.sourceId.length > IMPORTED_ANNOTATION_SOURCE_ID_MAX_LENGTH
  ) {
    return "Invalid edit source id.";
  }
  const box = candidate.box;
  if (!box || typeof box !== "object") return "Missing edit box.";
  const { leftPct, topPct, widthPct, heightPct } =
    box as Partial<ImportedAnnotationEditBox>;
  for (const value of [leftPct, topPct, widthPct, heightPct]) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return "Invalid edit box value.";
    }
  }
  if (leftPct! < 0 || leftPct! > 1 || topPct! < 0 || topPct! > 1) {
    return "Edit box out of page bounds.";
  }
  if (widthPct! <= 0 || widthPct! > 1 || heightPct! <= 0 || heightPct! > 1) {
    return "Invalid edit box size.";
  }
  if (leftPct! + widthPct! > 1 + PCT_SLACK || topPct! + heightPct! > 1 + PCT_SLACK) {
    return "Edit box exceeds page bounds.";
  }
  if (
    typeof candidate.rotationDeg !== "number" ||
    !Number.isFinite(candidate.rotationDeg) ||
    candidate.rotationDeg < 0 ||
    candidate.rotationDeg >= 360
  ) {
    return "Invalid edit rotation.";
  }
  if (typeof candidate.hidden !== "boolean") return "Invalid edit hidden flag.";
  return null;
}
