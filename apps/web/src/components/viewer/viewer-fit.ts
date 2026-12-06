import type { FitMode } from "./zoom-controls-model";
import {
  MAX_SCALE,
  MIN_SCALE,
  clamp,
  clampTransform,
  type ViewerTransform,
} from "./viewer-transform";

/** Space kept between a fitted page and the viewer's edges, in screen px. */
export const FIT_MARGIN_PX = 16;

type Size = { w: number; h: number };
/** A page's box inside the zoom layer, in unscaled layer px. */
export type LayerPageRect = { x: number; y: number; w: number; h: number };

/** The zoom that fits one page to the viewer (Survey's fitPage / fitWidth / fitHeight). */
export function fitScaleForPage(
  mode: FitMode,
  viewport: Size,
  page: Size,
  margin: number = FIT_MARGIN_PX,
  insetTop: number = 0,
): number | null {
  if (!(page.w > 0) || !(page.h > 0) || !(viewport.w > 0) || !(viewport.h > 0)) {
    return null;
  }
  const widthScale = Math.max(1, viewport.w - margin * 2) / page.w;
  const heightScale = Math.max(1, viewport.h - insetTop - margin * 2) / page.h;
  const scale =
    mode === "fit-width"
      ? widthScale
      : mode === "fit-height"
        ? heightScale
        : Math.min(widthScale, heightScale);
  return clamp(scale, MIN_SCALE, MAX_SCALE);
}

/**
 * The view that fits `page` with the given mode: centred across, and centred
 * down when it fits the height, otherwise its top just under the margin.
 */
export function fitTransformForPage(
  mode: FitMode,
  viewport: Size,
  layer: Size,
  page: LayerPageRect,
  margin: number = FIT_MARGIN_PX,
  insetTop: number = 0,
): ViewerTransform | null {
  const scale = fitScaleForPage(mode, viewport, page, margin, insetTop);
  if (scale === null) return null;
  return showPageAtScale(viewport, layer, page, scale, margin, insetTop);
}

/**
 * The view that shows `page` at `scale`: centred across, and centred down
 * when it fits the height, otherwise its top just under the margin.
 */
export function showPageAtScale(
  viewport: Size,
  layer: Size,
  page: LayerPageRect,
  scale: number,
  margin: number = FIT_MARGIN_PX,
  insetTop: number = 0,
): ViewerTransform {
  const pageScreenH = page.h * scale;
  const roomH = viewport.h - insetTop;
  const tx = viewport.w / 2 - (page.x + page.w / 2) * scale;
  const ty =
    pageScreenH <= roomH - margin * 2
      ? insetTop + roomH / 2 - (page.y + page.h / 2) * scale
      : insetTop + margin - page.y * scale;
  return clampTransform({ tx, ty, scale }, viewport.w, viewport.h, layer.w, layer.h, 0, insetTop);
}

/**
 * The page to fit: the active page when it is in the layer, else the page
 * nearest the middle of the viewer. Returns its box in unscaled layer px.
 */
export function findFitPageRect(
  viewport: HTMLElement,
  layer: HTMLElement,
  scale: number,
  activePageKey: string | null,
  wholeRow: boolean = true,
): LayerPageRect | null {
  if (!(scale > 0)) return null;
  const pages = [...layer.querySelectorAll<HTMLElement>("[data-page-key]")];
  if (pages.length === 0) return null;
  const viewportRect = viewport.getBoundingClientRect();
  const midX = viewportRect.left + viewportRect.width / 2;
  const midY = viewportRect.top + viewportRect.height / 2;
  const layout = layer.querySelector<HTMLElement>("[data-page-spread]");
  const across = layout?.dataset.pageScroll === "across";
  let page =
    (activePageKey &&
      pages.find((candidate) => candidate.dataset.pageKey === activePageKey && candidate.style.display !== "none")) ||
    null;
  if (!page) {
    let best = Infinity;
    for (const candidate of pages) {
      if (candidate.style.display === "none") continue;
      const rect = candidate.getBoundingClientRect();
      const distance = across
        ? Math.abs((rect.left + rect.right) / 2 - midX)
        : midY < rect.top ? rect.top - midY : midY > rect.bottom ? midY - rect.bottom : 0;
      if (distance < best) {
        best = distance;
        page = candidate;
      }
    }
  }
  if (!page) return null;
  const layerRect = layer.getBoundingClientRect();
  // Read the scale the layer is drawn at now; the caller's copy can be a
  // frame ahead of what is on screen.
  const drawnScale =
    layer.offsetWidth > 0 && layerRect.width > 0
      ? layerRect.width / layer.offsetWidth
      : scale;
  let rect: { left: number; top: number; right: number; bottom: number } =
    page.getBoundingClientRect();
  // Fit the row in Down mode and the column in Across mode.
  const spread = layout?.dataset.pageSpread;
  if (wholeRow && spread && spread !== "single") {
    const { top, left } = rect;
    for (const candidate of pages) {
      const other = candidate.getBoundingClientRect();
      const sameGroup = across ? Math.abs(other.left - left) <= 1 : Math.abs(other.top - top) <= 1;
      if (other.width <= 0 || !sameGroup) continue;
      rect = {
        left: Math.min(rect.left, other.left),
        top: Math.min(rect.top, other.top),
        right: Math.max(rect.right, other.right),
        bottom: Math.max(rect.bottom, other.bottom),
      };
    }
  }
  return {
    x: (rect.left - layerRect.left) / drawnScale,
    y: (rect.top - layerRect.top) / drawnScale,
    w: (rect.right - rect.left) / drawnScale,
    h: (rect.bottom - rect.top) / drawnScale,
  };
}
