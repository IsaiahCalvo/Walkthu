import { MAX_SCALE } from "./viewer-transform";
import { getDocumentMinimumScale } from "./pdfZoomMath";

export function viewerMinimumScale(viewport: { clientWidth: number; clientHeight: number }, natural: { w: number; h: number }) {
  // The measured column includes actual inter-page/floor gaps and borders.
  // Rebuilding it from page rectangles and an assumed gap leaves overflow at
  // the zoom-out limit, especially after mixed-document page reordering.
  return getDocumentMinimumScale({
    viewportWidth: viewport.clientWidth, viewportHeight: viewport.clientHeight,
    pageWidths: [natural.w], pageHeights: [natural.h], pageGap: 16,
  });
}

export function viewerMaximumScale() {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse) and (max-width: 768px)").matches ? 8 : MAX_SCALE;
}
