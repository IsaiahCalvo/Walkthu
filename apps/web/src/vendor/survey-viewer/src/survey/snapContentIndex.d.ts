// Walkthru's types for Survey's snapContentIndex.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type SnapContentIndex = {
  query(
    x: number,
    y: number,
    tolerance: number,
    options?: { onSegment?: boolean },
  ): {
    x: number;
    y: number;
    kind: "end" | "mid" | "on";
    distance: number;
    segment: [number, number, number, number];
  } | null;
};
/** The page's index when it is ready, else null (and the build is started). */
export function getPageSnapContentIndex(
  pdfDocument: object | null,
  pageNumber: number,
  options?: { onReady?: ((index: SnapContentIndex | null) => void) | null },
): SnapContentIndex | null;
