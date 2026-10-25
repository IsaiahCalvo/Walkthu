import type {
  ImportedPdfAnnotationEditBox,
  ImportedPdfAnnotationEditProposal,
  PersistedImportedPdfAnnotationEdit,
} from "@/lib/imported-pdf-annotation-edit-contract";
import { parsePersistedImportedPdfAnnotationEdit } from "@/lib/imported-pdf-annotation-edit-contract";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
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
    pageClamped.rotation-(annotation.sourceTextFrame?.rotation??0),
  );
  return {
    sourceId: annotation.id,
    ...(annotation.style?{style:annotation.style}:{}),
    ...(annotation.copySourceId?{copySourceId:annotation.copySourceId}:{}),
    ...(annotation.copyOrigin?{copyOrigin:annotation.copyOrigin}:{}),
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
    rotation: edit.rotationDeg+(annotation.sourceTextFrame?.rotation??0),
    hidden: edit.hidden,
    style:edit.style,
    copySourceId:edit.copySourceId,
    copyOrigin:edit.copyOrigin,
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
  const copies=edits.filter(edit=>edit.copySourceId&&!annotations.some(annotation=>annotation.id===edit.sourceId)).flatMap(edit=>{const original=edit.copyOrigin?.annotation??annotations.find(annotation=>annotation.id===edit.copySourceId);return original?[{...original,id:edit.sourceId,copySourceId:edit.copySourceId}]:[];});
  return [...annotations,...copies].map((annotation) => {
    const edit = editsBySource.get(annotation.id);
    return edit
      ? applyImportedPdfAnnotationEdit(annotation, edit, pageWidth, pageHeight)
      : annotation;
  });
}

export function restoreImportedPdfAnnotationSource(
  annotation: PdfImportedAnnotation,
): PdfImportedAnnotation {
  const sourceBox = annotation.sourceBox;
  if (!sourceBox) return annotation;
  return {
    ...annotation,
    ...sourceBox,
    rotation: 0,
    hidden: false,
    editRevision: 0,
  };
}
