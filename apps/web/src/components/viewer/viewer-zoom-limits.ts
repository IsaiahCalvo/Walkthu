import { getWidthFitMinimumScale } from "@/vendor/survey-viewer/src/utils/pdfZoomMath";
import { FIT_MARGIN_PX } from "./viewer-fit";
import { isPhoneWidth } from "./use-phone-width";

/**
 * Zoom limits, Survey's own (KAL-953). Survey keeps them in
 * src/components/PdfjsViewerContainer.jsx:174-179 (MIN_SCALE, MAX_SCALE,
 * MOBILE_MAX_SCALE) and docs/VIEWER-PAN-ZOOM-RULES.md rule 5:
 *
 *  - zooming in stops at 4000% on the desk and 800% on a phone (iPhones end
 *    WKWebView's content process past about 9-10x);
 *  - zooming out stops at a quarter of fit width (Drawboard's floor, the
 *    owner's pick 2026-10-27): the widest sheet is then a quarter of the band
 *    it fits, whatever the page count. Never below 1%.
 *
 * Walkthru's deep zoom stays inside its raster budget at 4000%: the sharp
 * detail is one viewport-sized tile per page on screen
 * (pdf-high-fidelity-tiles.ts), held to MAX_BITMAP_PX a side and
 * MAX_FULL_PAGE_SHARP_BITMAP_PIXELS in area at any zoom, and the full-page
 * raster stays at its own pixel budget (pdf-render-math.ts). Zooming deeper
 * only shows a smaller part of the page in that same tile, so the tile count
 * and its memory do not grow with the zoom (viewer-zoom-limits.test.ts).
 */
export const SURVEY_ABSOLUTE_MIN_SCALE = 0.01;
export const SURVEY_DESK_MAX_SCALE = 40;
export const SURVEY_PHONE_MAX_SCALE = 8;

export type ZoomLimits = { min: number; max: number };

export function zoomLimitsFor({
  viewportWidth,
  pageWidths,
  phone,
}: {
  viewportWidth: number;
  pageWidths: number[];
  phone: boolean;
}): ZoomLimits {
  const max = phone ? SURVEY_PHONE_MAX_SCALE : SURVEY_DESK_MAX_SCALE;
  // Survey's floor reads its fit width (the viewer less the page margins),
  // as Walkthru's Fit width does (viewer-fit.ts).
  const min = getWidthFitMinimumScale({
    viewportWidth: Math.max(1, viewportWidth - FIT_MARGIN_PX * 2),
    pageWidths,
    absoluteMinimumScale: SURVEY_ABSOLUTE_MIN_SCALE,
    maximumScale: max,
  });
  return { min: Math.min(min, max), max };
}

/** The unscaled widths of the pages in the zoom layer. */
export function layerPageWidths(layer: ParentNode | null | undefined): number[] {
  if (!layer) return [];
  const widths: number[] = [];
  for (const page of layer.querySelectorAll<HTMLElement>("[data-page-key]")) {
    const width = page.offsetWidth;
    if (width > 0) widths.push(width);
  }
  return widths;
}

/** The limits for this viewer as it is laid out now. */
export function readZoomLimits(
  viewport: HTMLElement | null | undefined,
  layer: ParentNode | null | undefined,
  phone: boolean = isPhoneWidth(),
): ZoomLimits {
  return zoomLimitsFor({
    viewportWidth: viewport?.clientWidth ?? 0,
    pageWidths: layerPageWidths(layer),
    phone,
  });
}

export function clampToZoomLimits(scale: number, limits: ZoomLimits): number {
  return Math.min(limits.max, Math.max(limits.min, scale));
}
