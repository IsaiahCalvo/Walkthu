export type ViewerTransform = { tx: number; ty: number; scale: number };

// Canvas layout uses96dpi; the source viewer minimum is1% of PDF point size.
export const MIN_SCALE = 0.0075;
export const MAX_SCALE = 40;
export const MAX_SETTLED_RASTER_SCALE = 14;
export const WHEEL_ZOOM_SENSITIVITY_MOUSE = 0.00145;
export const WHEEL_ZOOM_SENSITIVITY_PINCH = 0.0125;
export const PINCH_DELTA_THRESHOLD = 50;
export const PAGE_LAYOUT_SCALE = 1;
export const RASTERIZE_SETTLE_MS = 180;
export const LOW_ZOOM_DETAIL_RASTER_SCALE = 2.2;
export const WHEEL_PAN_SPEED = 1;
export const WHEEL_SHIFT_PAN_SPEED = 1;
export const WHEEL_DELTA_LINE_PX = 16;

const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function rasterTargetForDisplayScale(displayScale: number): number {
  if (displayScale <= 1) {
    return Math.max(displayScale, LOW_ZOOM_DETAIL_RASTER_SCALE);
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

export function clampTransform(
  raw: ViewerTransform,
  viewportW: number,
  viewportH: number,
  layerNaturalW: number,
  layerNaturalH: number,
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
  const tx =
    contentW <= viewportW
      ? (viewportW - contentW) / 2
      : Math.min(0, Math.max(viewportW - contentW, raw.tx));
  const ty =
    contentH <= viewportH
      ? (viewportH - contentH) / 2
      : Math.min(0, Math.max(viewportH - contentH, raw.ty));
  return { tx, ty, scale: raw.scale };
}
