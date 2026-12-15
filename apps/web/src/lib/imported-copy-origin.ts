import type { PdfImportedAnnotation } from "@/components/viewer/pdf-imported-annotations";

type Snapshot = Pick<PdfImportedAnnotation, "id" | "subtype" | "label" | "contents" | "left" | "top" |
  "width" | "height" | "rotation" | "originalRect" | "metadata">;

export type CopyScope = { walkthroughId: string; floorId: string; assetId: string; sourceAssetId: string };
export type ImportedCopyOrigin = CopyScope & { sourcePageIndex: number; annotation: Snapshot };

export function samePdf(a: CopyScope, b: CopyScope) {
  return a.walkthroughId === b.walkthroughId && a.floorId === b.floorId &&
    a.assetId === b.assetId && a.sourceAssetId === b.sourceAssetId;
}

// Store only the immutable source identity and shape. The edit owns the
// resolved paint and destination geometry, including after a second copy.
export function copyOrigin(scope: CopyScope & { pageIndex: number }, shape: PdfImportedAnnotation): ImportedCopyOrigin {
  if (shape.copyOrigin) return shape.copyOrigin;
  const { walkthroughId, floorId, assetId, sourceAssetId, pageIndex } = scope;
  const { subtype, label, contents, left, top, width, height, rotation, originalRect } = shape;
  return { walkthroughId, floorId, assetId, sourceAssetId, sourcePageIndex: pageIndex,
    annotation: { id: shape.copySourceId ?? shape.id, subtype, label, contents, left, top,
      width, height, rotation, originalRect, metadata: {} } };
}

export function validCopyOrigin(raw: ImportedCopyOrigin, source: string | undefined, uuid: (v: unknown) => boolean) {
  const bounded = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e9;
  if (!raw || typeof raw !== "object" || Object.keys(raw).length !== 6 ||
      ![raw.walkthroughId, raw.floorId, raw.assetId, raw.sourceAssetId].every(uuid) ||
      !Number.isInteger(raw.sourcePageIndex) || raw.sourcePageIndex < 0 || raw.sourcePageIndex > 9999) return false;
  const a = raw.annotation;
  return !!a && typeof a === "object" && Object.keys(a).length === 11 && !!source && a.id === source &&
    (a.subtype === "Square" || a.subtype === "Circle") &&
    [a.label, a.contents].every(v => typeof v === "string" && v.length <= 65536 && !v.includes("\0")) &&
    [a.left, a.top, a.width, a.height, a.rotation].every(bounded) &&
    a.width > 0 && a.width <= 100000 && a.height > 0 && a.height <= 100000 &&
    Array.isArray(a.originalRect) && a.originalRect.length === 4 && a.originalRect.every(bounded) &&
    !!a.metadata && typeof a.metadata === "object" && !Array.isArray(a.metadata) && !Object.keys(a.metadata).length;
}
