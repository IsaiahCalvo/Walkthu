export type ViewerTransform = { tx: number; ty: number; scale: number };

// The outer bounds any view may hold, Survey's (PdfjsViewerContainer.jsx:174-175):
// 1% to 4000%. A gesture or a zoom button stops at the tighter limits for the
// page and the device (viewer-zoom-limits.ts: 800% on a phone, a quarter of
// fit width at the bottom).
export const MIN_SCALE = 0.01;
export const MAX_SCALE = 40;
// The full-page raster never draws past 1400%: deeper, one viewport-sized
// detail tile owns sharpness (pdf-high-fidelity-tiles.ts).
export const MAX_SETTLED_RASTER_SCALE = 14;
export const WHEEL_ZOOM_SENSITIVITY_MOUSE = 0.00145;
export const WHEEL_ZOOM_SENSITIVITY_PINCH = 0.0125;
export const PINCH_DELTA_THRESHOLD = 50;
export const PAGE_LAYOUT_SCALE = 1;
export const RASTERIZE_SETTLE_MS = 180;
export const LOW_ZOOM_DETAIL_RASTER_SCALE = 1.5;
export const MIN_RASTER_TARGET = 0.25;
// A wheel or touchpad scroll moves the page 1:1, as Survey's native scroll
// does (KAL-953; it was 1.35x and 1.6x with Shift).
export const WHEEL_PAN_SPEED = 1;
export const WHEEL_SHIFT_PAN_SPEED = 1;
export const WHEEL_DELTA_LINE_PX = 40;

const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function rasterTargetForDisplayScale(displayScale: number): number {
  // Below 100% keep 1.5x headroom over the view rather than a fixed 2.2x:
  // a 36 x 24 in sheet fitted to the screen (about 35%) drew 6x the pixels
  // it showed, and every scroll frame paid for it.
  if (displayScale <= 1) {
    return Math.max(MIN_RASTER_TARGET, displayScale * LOW_ZOOM_DETAIL_RASTER_SCALE);
  }
  return Math.min(displayScale, MAX_SETTLED_RASTER_SCALE);
}

export function normalizeWheelDelta(
  delta: number,
  deltaMode: number,
  pageSize: number,
): number {
  if (deltaMode === DOM_DELTA_LINE) return delta * WHEEL_DELTA_LINE_PX;
  if (deltaMode === DOM_DELTA_PAGE) return delta * pageSize;
  return delta;
}

/**
 * Room kept above the first page on a phone, under the floating Pages and
 * notes buttons (44 px at top 8 px, plus a gap), so they never cover the
 * sheet's title at the opening fit. Survey keeps its phone controls off the
 * page the same way (#570).
 */
export const PHONE_CONTROLS_TOP_PX = 60;

/** The room to keep above the first page in a viewer this wide. */
export function phoneTopInset(viewportW: number): number {
  return viewportW > 0 && viewportW < 640 ? PHONE_CONTROLS_TOP_PX : 0;
}

export function clampTransform(
  raw: ViewerTransform,
  viewportW: number,
  viewportH: number,
  layerNaturalW: number,
  layerNaturalH: number,
  overscrollX: number = 0,
  insetTop: number = 0,
): ViewerTransform {
  if (
    layerNaturalW <= 0 ||
    layerNaturalH <= 0 ||
    viewportW <= 0 ||
    viewportH <= 0
  ) {
    return raw;
  }
  const contentW = layerNaturalW * raw.scale;
  const contentH = layerNaturalH * raw.scale;
  const slackX = Math.max(0, overscrollX);
  const tx =
    contentW <= viewportW
      ? slackX > 0
        ? clamp(
            raw.tx,
            (viewportW - contentW) / 2 - slackX,
            (viewportW - contentW) / 2 + slackX,
          )
        : (viewportW - contentW) / 2
      : Math.min(slackX, Math.max(viewportW - contentW - slackX, raw.tx));
  const top = Math.max(0, insetTop);
  const ty =
    contentH <= viewportH - top
      ? top + (viewportH - top - contentH) / 2
      : Math.min(top, Math.max(viewportH - contentH, raw.ty));
  return { tx, ty, scale: raw.scale };
}
