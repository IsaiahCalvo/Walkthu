import {
  canRepaintImportedPdfAnnotation,
  type PdfImportedAnnotation,
} from "./pdf-imported-annotations";

export const IMPORTED_PDF_ANNOTATION_SOURCE_ID_MAX_LENGTH = 256;
const GEOMETRY_EPSILON = 0.000001;
const MIN_GEOMETRY_SIZE = 0.000001;

export type ImportedPdfAnnotationEditBox = {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
};

export type ImportedPdfAnnotationEditProposal = {
  sourceId: string;
  box: ImportedPdfAnnotationEditBox;
  rotationDeg: number;
  hidden: boolean;
  expectedRevision: number;
};

export type PersistedImportedPdfAnnotationEdit = Omit<
  ImportedPdfAnnotationEditProposal,
  "expectedRevision"
> & {
  revision: number;
  updatedAt: string;
};

export function normalizeImportedPdfAnnotationRotation(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const normalized = ((value % 360) + 360) % 360;
  return Math.round(normalized * 10_000) / 10_000;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function rounded(value: number): number {
  return Math.round(value * 1_000_000_000) / 1_000_000_000;
}

export function clampImportedPdfAnnotationGeometry(
  box: ImportedPdfAnnotationEditBox,
  rotationDeg: number,
): ImportedPdfAnnotationEditBox {
  let width = clamp(
    finiteOr(box.widthPct, MIN_GEOMETRY_SIZE),
    MIN_GEOMETRY_SIZE,
    1,
  );
  let height = clamp(
    finiteOr(box.heightPct, MIN_GEOMETRY_SIZE),
    MIN_GEOMETRY_SIZE,
    1,
  );
  const radians =
    (normalizeImportedPdfAnnotationRotation(rotationDeg) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));

  let extentX = (cos * width + sin * height) / 2;
  let extentY = (sin * width + cos * height) / 2;
  const fitScale = Math.min(
    1,
    extentX > 0.5 ? 0.5 / extentX : 1,
    extentY > 0.5 ? 0.5 / extentY : 1,
  );
  width = Math.max(width * fitScale, MIN_GEOMETRY_SIZE);
  height = Math.max(height * fitScale, MIN_GEOMETRY_SIZE);
  extentX = (cos * width + sin * height) / 2;
  extentY = (sin * width + cos * height) / 2;

  const requestedCenterX = finiteOr(box.leftPct, 0) + width / 2;
  const requestedCenterY = finiteOr(box.topPct, 0) + height / 2;
  const centerX = clamp(requestedCenterX, extentX, 1 - extentX);
  const centerY = clamp(requestedCenterY, extentY, 1 - extentY);

  return {
    leftPct: rounded(centerX - width / 2),
    topPct: rounded(centerY - height / 2),
    widthPct: rounded(width),
    heightPct: rounded(height),
  };
}

export function rotatedGeometryCorners(
  box: ImportedPdfAnnotationEditBox,
  rotationDeg: number,
): Array<{ x: number; y: number }> {
  const centerX = box.leftPct + box.widthPct / 2;
  const centerY = box.topPct + box.heightPct / 2;
  const radians =
    (normalizeImportedPdfAnnotationRotation(rotationDeg) * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);

  return [
    [-box.widthPct / 2, -box.heightPct / 2],
    [box.widthPct / 2, -box.heightPct / 2],
    [box.widthPct / 2, box.heightPct / 2],
    [-box.widthPct / 2, box.heightPct / 2],
  ].map(([x, y]) => ({
    x: centerX + x! * cos - y! * sin,
    y: centerY + x! * sin + y! * cos,
  }));
}

export function validateImportedPdfAnnotationEditProposal(
  value: unknown,
): string | null {
  if (!value || typeof value !== "object") return "Missing edit payload.";
  const candidate = value as Partial<ImportedPdfAnnotationEditProposal>;
  if (
    typeof candidate.sourceId !== "string" ||
    candidate.sourceId.length === 0 ||
    candidate.sourceId.length > IMPORTED_PDF_ANNOTATION_SOURCE_ID_MAX_LENGTH ||
    candidate.sourceId.includes("\0")
  ) {
    return "Invalid edit source id.";
  }
  const box = candidate.box;
  if (!box || typeof box !== "object") return "Missing edit box.";
  const { leftPct, topPct, widthPct, heightPct } =
    box as Partial<ImportedPdfAnnotationEditBox>;
  for (const number of [leftPct, topPct, widthPct, heightPct]) {
    if (typeof number !== "number" || !Number.isFinite(number)) {
      return "Invalid edit box value.";
    }
  }
  if (leftPct! < 0 || leftPct! > 1 || topPct! < 0 || topPct! > 1) {
    return "Edit box out of page bounds.";
  }
  if (
    widthPct! < MIN_GEOMETRY_SIZE ||
    widthPct! > 1 ||
    heightPct! < MIN_GEOMETRY_SIZE ||
    heightPct! > 1
  ) {
    return "Invalid edit box size.";
  }
  if (
    leftPct! + widthPct! > 1 + GEOMETRY_EPSILON ||
    topPct! + heightPct! > 1 + GEOMETRY_EPSILON
  ) {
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
  if (
    rotatedGeometryCorners(
      box as ImportedPdfAnnotationEditBox,
      candidate.rotationDeg,
    ).some(
      ({ x, y }) =>
        x < -GEOMETRY_EPSILON ||
        x > 1 + GEOMETRY_EPSILON ||
        y < -GEOMETRY_EPSILON ||
        y > 1 + GEOMETRY_EPSILON,
    )
  ) {
    return "Rotated edit exceeds page bounds.";
  }
  if (typeof candidate.hidden !== "boolean") {
    return "Invalid edit hidden flag.";
  }
  if (
    !Number.isInteger(candidate.expectedRevision) ||
    candidate.expectedRevision! < 0
  ) {
    return "Invalid edit revision.";
  }
  return null;
}

export function importedPdfAnnotationProposal(
  annotation: PdfImportedAnnotation,
  pageWidth: number,
  pageHeight: number,
): ImportedPdfAnnotationEditProposal {
  const safeWidth = Number.isFinite(pageWidth) && pageWidth > 0 ? pageWidth : 1;
  const safeHeight =
    Number.isFinite(pageHeight) && pageHeight > 0 ? pageHeight : 1;
  const rotationDeg = normalizeImportedPdfAnnotationRotation(
    annotation.rotation,
  );
  const box = clampImportedPdfAnnotationGeometry(
    {
      leftPct: annotation.left / safeWidth,
      topPct: annotation.top / safeHeight,
      widthPct: annotation.width / safeWidth,
      heightPct: annotation.height / safeHeight,
    },
    rotationDeg,
  );
  return {
    sourceId: annotation.id,
    box,
    rotationDeg,
    hidden: Boolean(annotation.hidden),
    expectedRevision: annotation.editRevision,
  };
}

export function parsePersistedImportedPdfAnnotationEdit(
  value: unknown,
): PersistedImportedPdfAnnotationEdit | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<PersistedImportedPdfAnnotationEdit>;
  if (!Number.isInteger(candidate.revision) || candidate.revision! < 1) {
    return null;
  }
  if (typeof candidate.updatedAt !== "string" || !candidate.updatedAt) {
    return null;
  }
  const proposal = {
    sourceId: candidate.sourceId,
    box: candidate.box,
    rotationDeg: candidate.rotationDeg,
    hidden: candidate.hidden,
    expectedRevision: candidate.revision! - 1,
  };
  if (validateImportedPdfAnnotationEditProposal(proposal) !== null) return null;
  return {
    sourceId: proposal.sourceId!,
    box: proposal.box!,
    rotationDeg: proposal.rotationDeg!,
    hidden: proposal.hidden!,
    revision: candidate.revision!,
    updatedAt: candidate.updatedAt,
  };
}

export function applyImportedPdfAnnotationEdit(
  annotation: PdfImportedAnnotation,
  edit: PersistedImportedPdfAnnotationEdit,
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation {
  if (
    annotation.id !== edit.sourceId ||
    !Number.isFinite(pageWidth) ||
    pageWidth <= 0 ||
    !Number.isFinite(pageHeight) ||
    pageHeight <= 0
  ) {
    return annotation;
  }
  const canApplyGeometry = canRepaintImportedPdfAnnotation(annotation);
  return {
    ...annotation,
    left: canApplyGeometry ? edit.box.leftPct * pageWidth : annotation.left,
    top: canApplyGeometry ? edit.box.topPct * pageHeight : annotation.top,
    width: canApplyGeometry ? edit.box.widthPct * pageWidth : annotation.width,
    height: canApplyGeometry
      ? edit.box.heightPct * pageHeight
      : annotation.height,
    rotation: canApplyGeometry ? edit.rotationDeg : annotation.rotation,
    hidden: canApplyGeometry ? edit.hidden : Boolean(annotation.hidden),
    editRevision: edit.revision,
  };
}

export function applyImportedPdfAnnotationEdits(
  annotations: PdfImportedAnnotation[],
  edits: readonly PersistedImportedPdfAnnotationEdit[],
  pageWidth: number,
  pageHeight: number,
): PdfImportedAnnotation[] {
  if (annotations.length === 0 || edits.length === 0) return annotations;
  const editsBySource = new Map(edits.map((edit) => [edit.sourceId, edit]));
  return annotations.map((annotation) => {
    const edit = editsBySource.get(annotation.id);
    return edit
      ? applyImportedPdfAnnotationEdit(annotation, edit, pageWidth, pageHeight)
      : annotation;
  });
}
