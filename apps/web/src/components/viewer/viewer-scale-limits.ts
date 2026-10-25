import {VIEWER_PAGE_GAP,fromSurveyZoom} from "./viewer-zoom-units";
import {viewerSideInsets} from "./viewer-side-room";
import { MAX_SCALE } from "./viewer-transform";
import { getDocumentMinimumScale } from "./pdfZoomMath";

export function viewerMinimumScale(viewport: { clientWidth: number; clientHeight: number; closest?:Element["closest"];getBoundingClientRect?:()=>DOMRect }, natural: { w: number; h: number }) {
  // The measured column includes actual inter-page/floor gaps and borders.
  // Rebuilding it from page rectangles and an assumed gap leaves overflow at
  // the zoom-out limit, especially after mixed-document page reordering.
  const room=viewport.closest && viewport.getBoundingClientRect ? viewerSideInsets(viewport as HTMLElement) : {left:0,right:0};
  return getDocumentMinimumScale({
    viewportWidth: Math.max(80,viewport.clientWidth-room.left-room.right), viewportHeight: viewport.clientHeight,
    pageWidths: [natural.w], pageHeights: [natural.h], pageGap: VIEWER_PAGE_GAP, absoluteMinimumScale:fromSurveyZoom(.01),
  });
}

export function viewerMaximumScale() {
  return fromSurveyZoom(typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse) and (max-width: 768px)").matches ? 8 : MAX_SCALE);
}
