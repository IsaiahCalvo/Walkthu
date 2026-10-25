import {validImportedPdfTextStyle,type ImportedPdfTextStyle} from "./imported-pdf-text-style";
import {validImportedCopyOrigin,type ImportedAnnotationCopyOrigin} from "./imported-annotation-copy-origin";
export const IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH = 64;
export const IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAGE_INDEX = 2_147_483_647;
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

export type ImportedPdfAnnotationStyle={cloudIntensity?:number;text?:ImportedPdfTextStyle;borderOpacity?:number;fillColor?:string;fillOpacity?:number;color?:string;widthPx?:number;opacity?:number;lineStyle?:"solid"|"dashed"|"dotted"|"cloud";locked?:boolean;order?:number};
export function validImportedPdfAnnotationStyle(value:unknown):value is ImportedPdfAnnotationStyle{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const style=value as Record<string,unknown>;
 return Object.keys(style).every(key=>["cloudIntensity","text","borderOpacity","color","fillColor","fillOpacity","widthPx","opacity","lineStyle","locked","order"].includes(key))
 &&(style.cloudIntensity===undefined||typeof style.cloudIntensity==="number"&&Number.isFinite(style.cloudIntensity)&&style.cloudIntensity>=1&&style.cloudIntensity<=20)
 &&(style.text===undefined||validImportedPdfTextStyle(style.text))
 &&(style.borderOpacity===undefined||typeof style.borderOpacity==="number"&&Number.isFinite(style.borderOpacity)&&style.borderOpacity>=0&&style.borderOpacity<=1)
 &&(style.color===undefined||typeof style.color==="string"&&/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(style.color))
 &&(style.fillColor===undefined||style.fillColor==="none"||typeof style.fillColor==="string"&&/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(style.fillColor))
 &&(style.fillOpacity===undefined||typeof style.fillOpacity==="number"&&Number.isFinite(style.fillOpacity)&&style.fillOpacity>=0&&style.fillOpacity<=1)
 &&(style.widthPx===undefined||typeof style.widthPx==="number"&&Number.isFinite(style.widthPx)&&style.widthPx>0&&style.widthPx<=200)
 &&(style.opacity===undefined||typeof style.opacity==="number"&&Number.isFinite(style.opacity)&&style.opacity>=0&&style.opacity<=1)
 &&(style.lineStyle===undefined||["solid","dashed","dotted","cloud"].includes(String(style.lineStyle)))
 &&(style.locked===undefined||typeof style.locked==="boolean")
 &&(style.order===undefined||typeof style.order==="number"&&Number.isFinite(style.order)&&Math.abs(style.order)<=1e12);
}
export type ImportedPdfAnnotationEditProposal = {
  sourceId: string;
  style?:ImportedPdfAnnotationStyle;
  copySourceId?:string;
  copyOrigin?:ImportedAnnotationCopyOrigin;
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
    !hasExactKeys(Object.fromEntries(Object.entries(value).filter(([key])=>key!=="style"&&key!=="copySourceId"&&key!=="copyOrigin")), [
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
  if(candidate.style!==undefined&&!validImportedPdfAnnotationStyle(candidate.style))return "Invalid edit style.";
  if(candidate.copySourceId!==undefined&&(typeof candidate.copySourceId!=="string"||!/^copy:[0-9a-f-]{36}$/i.test(candidate.sourceId??"")||!/^([1-9][0-9]*)R([0-9]*)$/.test(candidate.copySourceId)))return "Invalid edit copy source.";
  if(candidate.copyOrigin!==undefined&&(!validImportedCopyOrigin(candidate.copyOrigin)||candidate.copyOrigin.annotation.id!==candidate.copySourceId))return "Invalid edit copy origin.";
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
    ...(candidate.style===undefined?{}:{style:candidate.style}),
    ...(candidate.copySourceId===undefined?{}:{copySourceId:candidate.copySourceId}),
    ...(candidate.copyOrigin===undefined?{}:{copyOrigin:candidate.copyOrigin}),
    box: candidate.box,
    rotationDeg: candidate.rotationDeg,
    hidden: candidate.hidden,
    expectedRevision: candidate.revision! - 1,
  };
  if (validateImportedPdfAnnotationEditProposal(proposal) !== null) return null;
  return {
    sourceId: proposal.sourceId!,
    ...(proposal.style===undefined?{}:{style:proposal.style}),
    ...(proposal.copySourceId===undefined?{}:{copySourceId:proposal.copySourceId}),
    ...(proposal.copyOrigin===undefined?{}:{copyOrigin:proposal.copyOrigin}),
    box: proposal.box!,
    rotationDeg: proposal.rotationDeg!,
    hidden: proposal.hidden!,
    revision: candidate.revision!,
    updatedAt: candidate.updatedAt,
  };
}
