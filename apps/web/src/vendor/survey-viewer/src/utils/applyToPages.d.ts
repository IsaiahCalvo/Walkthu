// Walkthru's types for Survey's applyToPages.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export function applyToPagesTargets(options?: {
  mode?: "all" | "pages";
  text?: string;
  pageCount?: number;
  sourcePage?: number | null;
}): { pages: number[]; error: string | null };
export function applyToPagesToast(pageCount: number): string;
