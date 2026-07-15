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
