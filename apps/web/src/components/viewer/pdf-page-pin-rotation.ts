import type { PageRotation } from "@walkthrough/shared";

export function normalizePdfPageRotation(value: unknown): PageRotation {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const normalized = ((numeric % 360) + 360) % 360;
  return normalized === 0 ||
    normalized === 90 ||
    normalized === 180 ||
    normalized === 270
    ? normalized
    : 0;
}

/** React-PDF originalWidth/Height already include intrinsic rotation. Canonical pins do not. */
export function canonicalPdfPageSize(displaySize: { width: number; height: number } | null, rotation: PageRotation) {
  if (!displaySize) return null;
  return rotation === 90 || rotation === 270 ?
    { width: displaySize.height, height: displaySize.width } : { ...displaySize };
}
