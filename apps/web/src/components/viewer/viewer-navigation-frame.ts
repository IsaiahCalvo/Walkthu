import { measureViewerPages, type ViewerPageBox } from "./viewer-fit";
import { viewerSideInsets, viewerTopInset } from "./viewer-side-room";
import { viewerTopRoom } from "./viewer-top-room";
import { VIEWER_PAGE_GAP } from "./viewer-zoom-units";
import { clamp, type ViewerTransform } from "./viewer-transform";
import {
  resolveCentredPageLeft,
  resolveDocumentColumnWidth,
  resolveDocumentScrollLeftMax,
} from "./survey/utils/pdfPageColumn";

export function navigationDocumentBounds(pages: ViewerPageBox[]) {
  if (!pages.length) return null;
  return {
    left: Math.min(...pages.map(page => page.left)),
    right: Math.max(...pages.map(page => page.left + page.width)),
    top: Math.min(...pages.map(page => page.top)),
    bottom: Math.max(...pages.map(page => page.top + page.height)),
  };
}

export function clampPublicNavigation(
  raw: ViewerTransform,
  viewport: HTMLElement,
  current: ViewerTransform,
): ViewerTransform {
  const bounds = navigationDocumentBounds(measureViewerPages(viewport, current));
  if (!bounds) return raw;
  const room = viewerSideInsets(viewport);
  // The host column is sized from its first page. Wider centered pages can
  // have negative world x; Source's scroll bounds use the whole page column.
  const pageWidth = (bounds.right - bounds.left) * raw.scale;
  const columnWidth = resolveDocumentColumnWidth({viewportWidth:viewport.clientWidth, widestPageWidth:pageWidth, padX:20});
  const maxTx = resolveCentredPageLeft({pageWidth, columnWidth, sideLeft:room.left}) - bounds.left * raw.scale;
  const minTx = maxTx - resolveDocumentScrollLeftMax({columnWidth, viewportWidth:viewport.clientWidth, sideLeft:room.left, sideRight:room.right});
  // Map the host's real first-page offset to Source's zoomed page gap. Only
  // explicit public navigation uses this mapping; saved cameras stay exact.
  const originY = (bounds.top - VIEWER_PAGE_GAP) * raw.scale;
  const contentHeight = (bounds.bottom - bounds.top + 2 * VIEWER_PAGE_GAP) * raw.scale;
  const top = viewerTopRoom(viewport, viewerTopInset(viewport), contentHeight, raw.ty + originY, false);
  const maxTy = top.padTop - originY;
  const minTy = maxTy - Math.max(0, top.scrollHeight - viewport.clientHeight);
  return {...raw, tx:clamp(raw.tx,minTx,maxTx), ty:clamp(raw.ty,minTy,maxTy)};
}
