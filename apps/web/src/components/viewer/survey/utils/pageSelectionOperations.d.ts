export function normalizePageSelection(
  pages: number | number[],
  pageCount?: number,
): number[];
export function duplicatePages(
  pageCount: number,
  pages: number[],
): {
  operations: Array<{ type: "duplicate"; page: number }>;
  selection: number[];
};
export function copyPagesAfter(
  pageCount: number,
  pages: number[],
  afterPage: number,
): {
  operations: Array<{ type: "copy"; source: number; afterPage: number }>;
  selection: number[];
};
export function movePagesNextTo(
  pageCount: number,
  pages: number[],
  anchorPage: number,
  position?: "above" | "below",
): { order: number[]; operations: unknown[]; selection: number[] };
