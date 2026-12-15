import { validCopyOrigin } from "./imported-copy-origin";
import { validImportedPdfAnnotationStyle, type ImportedPdfAnnotationStyle } from "./imported-pdf-annotation-style";
export type { ImportedPdfAnnotationStyle } from "./imported-pdf-annotation-style";
export { validImportedPdfAnnotationStyle } from "./imported-pdf-annotation-style";

export const IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH = 64;
export const IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAGE_INDEX = 9_999;
// Copied pages take an index above 1,000,000 (see page-order.ts); the database
// accepts edits there too.
const FIRST_ADDED_PAGE_INDEX = 1_000_001;

/** A page index an imported edit may name: a file page or a copied page. */
export function isImportedPdfAnnotationEditPageIndex(value: unknown): value is number {
  return (
    Number.isSafeInteger(value) &&
    ((value as number) >= 0 && ((value as number) <= IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAGE_INDEX ||
      (value as number) >= FIRST_ADDED_PAGE_INDEX))
  );
}
export const IMPORTED_PDF_ANNOTATION_EDIT_MAX_READ_ROWS = 10_000;
export const IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAYLOAD_BYTES = 131_072;
export const IMPORTED_PDF_ANNOTATION_SOURCE_ID_MAX_LENGTH = 256;
export const IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON =
  "Could not save imported PDF edits. Try again.";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const GEOMETRY_EPSILON = 0.000001;
const MIN_GEOMETRY_SIZE = 0.000001;
const MAX_REVISION = 2_147_483_646;

export type ImportedPdfAnnotationEditBox = {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
};

export type ImportedPdfAnnotationEditProposal = {
  sourceId: string;
  copySourceId?: string;
  copyOrigin?: import("@/lib/imported-copy-origin").ImportedCopyOrigin;
  style?: ImportedPdfAnnotationStyle;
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

export type ImportedPdfAnnotationConflictState =
  | {
      sourceId: string;
      present: false;
      revision: 0;
    }
  | {
      sourceId: string;
      present: true;
      revision: number;
      edit: PersistedImportedPdfAnnotationEdit;
    };

export function isImportedPdfAnnotationEditUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function encodedImportedPdfAnnotationEditBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export function rotatedImportedPdfAnnotationEditCorners(
  box: ImportedPdfAnnotationEditBox,
  rotationDeg: number,
): Array<{ x: number; y: number }> {
  const centerX = box.leftPct + box.widthPct / 2;
  const centerY = box.topPct + box.heightPct / 2;
  const radians = (rotationDeg * Math.PI) / 180;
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
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !hasExactKeys(value, [
      ...(Object.hasOwn(value, "copySourceId") ? ["copySourceId"] : []),
      ...(Object.hasOwn(value, "copyOrigin") ? ["copyOrigin"] : []),
      ...(Object.hasOwn(value, "style") ? ["style"] : []),
      "sourceId",
      "box",
      "rotationDeg",
      "hidden",
      "expectedRevision",
    ])
  ) {
    return "Invalid edit payload.";
  }
  const candidate = value as Partial<ImportedPdfAnnotationEditProposal>;
  if (
    typeof candidate.sourceId !== "string" ||
    candidate.sourceId.length === 0 ||
    candidate.sourceId.length > IMPORTED_PDF_ANNOTATION_SOURCE_ID_MAX_LENGTH ||
    candidate.sourceId.includes("\0")
  ) {
    return "Invalid edit source id.";
  }
  if (candidate.copySourceId !== undefined || candidate.sourceId.startsWith("copy:")) {
    if (!candidate.sourceId.startsWith("copy:") || !isImportedPdfAnnotationEditUuid(candidate.sourceId.slice(5)) ||
      typeof candidate.copySourceId !== "string" || !/^[1-9]\d*R\d*$/.test(candidate.copySourceId) ||
      candidate.copySourceId.length > IMPORTED_PDF_ANNOTATION_SOURCE_ID_MAX_LENGTH) return "Invalid copy source.";
  }
  if (candidate.copyOrigin !== undefined && !validCopyOrigin(candidate.copyOrigin, candidate.copySourceId, isImportedPdfAnnotationEditUuid)) return "Invalid copy origin.";
  if (candidate.style !== undefined && !validImportedPdfAnnotationStyle(candidate.style)) return "Invalid edit style.";
  const box = candidate.box;
  if (
    !box ||
    typeof box !== "object" ||
    Array.isArray(box) ||
    !hasExactKeys(box, ["leftPct", "topPct", "widthPct", "heightPct"])
  ) {
    return "Invalid edit box.";
  }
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
  if (typeof candidate.hidden !== "boolean") {
    return "Invalid edit hidden flag.";
  }
  if (
    !Number.isInteger(candidate.expectedRevision) ||
    candidate.expectedRevision! < 0 ||
    candidate.expectedRevision! > MAX_REVISION
  ) {
    return "Invalid edit revision.";
  }
  return null;
}

function hasExactKeys(value: object, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return (
    keys.length === expected.length &&
    expected.every((key) => Object.prototype.hasOwnProperty.call(value, key))
  );
}

export function parsePersistedImportedPdfAnnotationEdit(
  value: unknown,
): PersistedImportedPdfAnnotationEdit | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<PersistedImportedPdfAnnotationEdit>;
  if (
    !Number.isInteger(candidate.revision) ||
    candidate.revision! < 1 ||
    candidate.revision! > MAX_REVISION + 1
  ) {
    return null;
  }
  if (
    typeof candidate.updatedAt !== "string" ||
    !candidate.updatedAt ||
    !Number.isFinite(Date.parse(candidate.updatedAt))
  ) {
    return null;
  }
  const proposal = {
    sourceId: candidate.sourceId,
    ...(candidate.copySourceId === undefined ? {} : { copySourceId: candidate.copySourceId }),
    ...(candidate.copyOrigin === undefined ? {} : { copyOrigin: candidate.copyOrigin }),
    ...(candidate.style === undefined ? {} : { style: candidate.style }),
    box: candidate.box,
    rotationDeg: candidate.rotationDeg,
    hidden: candidate.hidden,
    expectedRevision: candidate.revision! - 1,
  };
  if (validateImportedPdfAnnotationEditProposal(proposal) !== null) return null;
  return {
    sourceId: proposal.sourceId!,
    ...(proposal.copySourceId === undefined ? {} : { copySourceId: proposal.copySourceId }),
    ...(proposal.copyOrigin === undefined ? {} : { copyOrigin: proposal.copyOrigin }),
    ...(proposal.style === undefined ? {} : { style: proposal.style }),
    box: proposal.box!,
    rotationDeg: proposal.rotationDeg!,
    hidden: proposal.hidden!,
    revision: candidate.revision!,
    updatedAt: candidate.updatedAt,
  };
}
