import type {
  ImportedPdfAnnotationEditBox,
  ImportedPdfAnnotationEditProposal,
  PersistedImportedPdfAnnotationEdit,
} from "@/lib/imported-pdf-annotation-edit-contract";
import { copiedShape } from "@/lib/imported-copy-origin";
import { parsePersistedImportedPdfAnnotationEdit } from "@/lib/imported-pdf-annotation-edit-contract";
import { isEditableImportedMark, isLockedInPdf, type PdfImportedAnnotation } from "./pdf-imported-annotations";
import { clampImportedAnnotationToPage } from "./pdf-imported-annotation-overlay-model";

const MIN_GEOMETRY_SIZE = 0.000001;

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function rounded(value: number): number {
  return Math.round(value * 1_000_000_000) / 1_000_000_000;
}

export function normalizeImportedPdfAnnotationRotation(value: number): number {
  const normalized = ((finiteOr(value, 0) % 360) + 360) % 360;
  const rounded = Math.round(normalized * 10_000) / 10_000;
  return rounded % 360;
}

export function clampImportedPdfAnnotationGeometry(
  box: ImportedPdfAnnotationEditBox,
): ImportedPdfAnnotationEditBox {
  const width = clamp(
    finiteOr(box.widthPct, MIN_GEOMETRY_SIZE),
    MIN_GEOMETRY_SIZE,
    1,
  );
  const height = clamp(
    finiteOr(box.heightPct, MIN_GEOMETRY_SIZE),
    MIN_GEOMETRY_SIZE,
    1,
  );
  return {
    leftPct: rounded(clamp(finiteOr(box.leftPct, 0), 0, 1 - width)),
    topPct: rounded(clamp(finiteOr(box.topPct, 0), 0, 1 - height)),
    widthPct: rounded(width),
    heightPct: rounded(height),
  };
}

export function importedPdfAnnotationProposal(
  annotation: PdfImportedAnnotation,
  pageWidth: number,
  pageHeight: number,
): ImportedPdfAnnotationEditProposal {
  const safeWidth = Number.isFinite(pageWidth) && pageWidth > 0 ? pageWidth : 1;
  const safeHeight = Number.isFinite(pageHeight) && pageHeight > 0 ? pageHeight : 1;
  const pageClamped = clampImportedAnnotationToPage(
    annotation,
    safeWidth,
    safeHeight,
  );
  const rotationDeg = normalizeImportedPdfAnnotationRotation(
    pageClamped.rotation,
  );
  // An empty style requests the original PDF paint. Using the style-aware
  // RPC for shapes also recovers a concurrent paint change on a geometry save.
  const style = annotation.style ?? (isEditableImportedMark(annotation.subtype) ? {} : undefined);
  return {
    sourceId: annotation.id,
    ...(annotation.copyOrigin ? { copyOrigin: annotation.copyOrigin } : {}), ...(annotation.copySourceId ? {copySourceId: annotation.copySourceId} : {}),
    ...(style === undefined ? {} : { style }),
    box: clampImportedPdfAnnotationGeometry(
      {
        leftPct: pageClamped.left / safeWidth,
        topPct: pageClamped.top / safeHeight,
        widthPct: pageClamped.width / safeWidth,
        heightPct: pageClamped.height / safeHeight,
      },
    ),
    rotationDeg,
    hidden: Boolean(annotation.hidden),
    expectedRevision: Number.isInteger(annotation.editRevision)
      ? Math.max(annotation.editRevision ?? 0, 0)
      : 0,
  };
}

export function applyImportedPdfAnnotationEdit(
  annotation: PdfImportedAnnotation,
  value: PersistedImportedPdfAnnotationEdit,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  const edit = parsePersistedImportedPdfAnnotationEdit(value);
  if (
    !edit ||
    annotation.id !== edit.sourceId ||
    !Number.isFinite(pageWidth) ||
    pageWidth <= 0 ||
    !Number.isFinite(pageHeight) ||
    pageHeight <= 0
  ) {
    return annotation;
  }
  return clampImportedAnnotationToPage({
    ...annotation,
    left: edit.box.leftPct * pageWidth,
    top: edit.box.topPct * pageHeight,
    width: edit.box.widthPct * pageWidth,
    height: edit.box.heightPct * pageHeight,
    rotation: edit.rotationDeg,
    hidden: edit.hidden,
    style: edit.style ?? annotation.style,
    editRevision: edit.revision,
  }, pageWidth, pageHeight);
}

export function applyImportedPdfAnnotationEdits(
  annotations: PdfImportedAnnotation[],
  edits: readonly PersistedImportedPdfAnnotationEdit[],
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation[] {
  if (edits.length === 0) return annotations;
  const editsBySource = new Map(edits.map((edit) => [edit.sourceId, edit]));
  const sources = new Map(annotations.map(annotation => [annotation.id, annotation]));
  const copies: PdfImportedAnnotation[] = [];
  for (const edit of edits) {
    if (!edit.copySourceId || sources.has(edit.sourceId)) continue;
    if (!parsePersistedImportedPdfAnnotationEdit(edit)) continue;
    const original = edit.copyOrigin ? copiedShape(edit.copyOrigin) : sources.get(edit.copySourceId);
    if (original) copies.push({...original, ...(edit.copyOrigin ? { copyOrigin: edit.copyOrigin } : {}), id: edit.sourceId, copySourceId: edit.copySourceId, editRevision: 0});
  }
  return [...annotations, ...copies].map((annotation) => {
    const edit = editsBySource.get(annotation.id);
    return edit
      ? applyImportedPdfAnnotationEdit(annotation, edit, pageWidth, pageHeight)
      : annotation;
  });
}

/**
 * A page read again after a save: a mark keeps the change made on it since,
 * and a copy not saved yet stays. Only a newer saved version replaces one.
 */
export function keepNewerImportedMarks(
  shown: PdfImportedAnnotation[],
  loaded: PdfImportedAnnotation[],
): PdfImportedAnnotation[] {
  const shownById = new Map(shown.map((annotation) => [annotation.id, annotation]));
  const loadedIds = new Set(loaded.map(({ id }) => id));
  return [
    ...loaded.map((annotation) => {
      const here = shownById.get(annotation.id);
      return here && (here.editRevision ?? 0) >= (annotation.editRevision ?? 0) ? here : annotation;
    }),
    ...shown.filter((annotation) => annotation.copySourceId && !loadedIds.has(annotation.id)),
  ];
}

export function restoreImportedPdfAnnotationSource(
  annotation: PdfImportedAnnotation,
): PdfImportedAnnotation {
  if (annotation.copySourceId) return {...annotation, hidden: true, editRevision: 0};
  const sourceBox = annotation.sourceBox;
  if (!sourceBox) return annotation;
  return {
    ...annotation,
    ...sourceBox,
    rotation: 0,
    ...annotation.sourceFrame,
    hidden: false,
    editRevision: 0,
    style: isLockedInPdf(annotation.subtype, annotation.metadata.annotationFlags) ? { locked: true } : undefined,
  };
}
