/** Same drawing units as the web pin. The visible marker follows page zoom. */
export const NODE = 22;

/** Extra touch room, independent of the page zoom. A 22-point dot at fit
 * gets a 44-point target, without a 55-point invisible margin at 5x. */
export function nodeHitSlop(zoom: number) {
  "worklet";
  return (44 - NODE) / 2 / Math.max(1, zoom);
}

/** The largest page of this shape that fits the box, leaving `gap` on every side. */
export function fitPage(box: { width: number; height: number }, aspect: number, gap = 0) {
  const width = Math.max(box.width - gap * 2, 1);
  const height = Math.max(box.height - gap * 2, 1);
  if (width / height > aspect) return { width: Math.round(height * aspect), height: Math.round(height) };
  return { width: Math.round(width), height: Math.round(width / aspect) };
}

/**
 * How far to slide a Node's name sideways so all of it stays on the page.
 * The name sits centred under the dot at `centre` (points from the page's
 * left edge); `width` is the name's drawn width. A name wider than the page
 * centres on the page.
 */
export function tagShift(centre: number, width: number, pageWidth: number) {
  if (!(width > 0) || !(pageWidth > 0)) return 0;
  if (width >= pageWidth) return pageWidth / 2 - centre;
  const half = width / 2;
  return Math.min(Math.max(centre, half), pageWidth - half) - centre;
}

/**
 * Where a dragged node lands, as a share of the page (0 to 1). `start` is the
 * node's spot in percent of the page; `dx`/`dy` are the finger's travel in
 * screen points at pinch `zoom`. A drop past an edge stays on the page.
 */
export function dropSpot(
  start: { x: number; y: number },
  page: { width: number; height: number },
  travel: { dx: number; dy: number },
  zoom = 1,
) {
  const scale = zoom > 0 ? zoom : 1;
  const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
  return {
    xPct: clamp(start.x / 100 + travel.dx / scale / page.width),
    yPct: clamp(start.y / 100 + travel.dy / scale / page.height),
  };
}

/**
 * The part of the plan to zoom to so a Node found from the list shows above
 * the sheet that opens over the plan's lower half. `spot` is the Node's place
 * in percent of the page; the page sits centred in a `box` the size of the
 * plan area. The Node lands across the middle and `fromTop` of the way down,
 * at `zoom` or more. The rect is in the zoom view's own (unzoomed) points.
 */
export function focusRect(
  spot: { x: number; y: number },
  page: { width: number; height: number },
  box: { width: number; height: number },
  zoom: number,
  fromTop = 0.3,
) {
  const scale = Math.max(zoom, 1);
  const width = box.width / scale;
  const height = box.height / scale;
  const nodeX = (box.width - page.width) / 2 + (spot.x / 100) * page.width;
  const nodeY = (box.height - page.height) / 2 + (spot.y / 100) * page.height;
  return { x: nodeX - width / 2, y: nodeY - height * fromTop, width, height };
}

export function zoomAt(
  current: { scale: number; x: number; y: number },
  focal: { x: number; y: number },
  requestedScale: number,
  min = 1,
) {
  "worklet";
  const scale = Math.min(MAX_PLAN_ZOOM, Math.max(min, requestedScale));
  const ratio = scale / (current.scale > 0 ? current.scale : 1);
  return {
    scale,
    x: focal.x - (focal.x - current.x) * ratio,
    y: focal.y - (focal.y - current.y) * ratio,
  };
}

export function boundPlan(
  transform: { scale: number; x: number; y: number },
  page: { width: number; height: number },
  viewport: { width: number; height: number },
) {
  "worklet";
  const freeX = viewport.width - page.width * transform.scale;
  const freeY = viewport.height - page.height * transform.scale;
  return {
    scale: transform.scale,
    x: freeX >= 0 ? freeX / 2 : Math.min(0, Math.max(freeX, transform.x)),
    y: freeY >= 0 ? freeY / 2 : Math.min(0, Math.max(freeY, transform.y)),
  };
}

/** Survey zooms to 4000%; a phone plan zooms to 20x the fitted page (2000%). */
export const MAX_PLAN_ZOOM = 20;

/**
 * How finely a Node's pin and tag are drawn for this zoom. Nodes stay on the
 * page and grow with it, as Survey's markers do (they are page content, kept
 * pixel-locked at every zoom). A view drawn at 1x and then scaled 20 times is
 * a blurred bitmap, so the marker is laid out this many times larger and
 * scaled back down: its text, glyph and icon are drawn near screen size.
 * Kept to 4x, so many Nodes on a page never hold huge bitmaps.
 */
export function markerDetail(scale: number) {
  "worklet";
  if (!(scale >= 1.5)) return 1;
  return scale >= 3 ? 4 : 2;
}

export type ZoomTarget = "page" | "width" | "height" | number;

/** Numeric zoom is relative to fit-page. Fit options center the entire axis. */
export function setPlanZoom(
  target: ZoomTarget,
  current: { scale: number; x: number; y: number },
  page: { width: number; height: number },
  viewport: { width: number; height: number },
) {
  if (!page.width || !page.height || !viewport.width || !viewport.height) return current;
  const center = { x: viewport.width / 2, y: viewport.height / 2 };
  if (typeof target === "number") {
    if (!Number.isFinite(target)) return current;
    return boundPlan(zoomAt(current, center, target / 100), page, viewport);
  }
  const fit = target === "width" ? viewport.width / page.width
    : target === "height" ? viewport.height / page.height : 1;
  const scale = Math.min(MAX_PLAN_ZOOM, Math.max(1, fit));
  return { scale, x: center.x - page.width * scale / 2, y: center.y - page.height * scale / 2 };
}

/**
 * Which fit the view is in now, for the View card's check: the one last
 * chosen if the view still shows it, else any fit it happens to match, else
 * none. A pinch or a page change can leave the last choice behind (review 2,
 * item 14).
 */
export function fitInUse(
  current: { scale: number; x: number; y: number },
  page: { width: number; height: number },
  viewport: { width: number; height: number },
  preferred: Exclude<ZoomTarget, number> | null,
): Exclude<ZoomTarget, number> | null {
  const near = (target: Exclude<ZoomTarget, number>) => {
    const fit = setPlanZoom(target, current, page, viewport);
    return Math.abs(fit.scale - current.scale) < 0.005 && Math.abs(fit.x - current.x) < 1 && Math.abs(fit.y - current.y) < 1;
  };
  const order: Exclude<ZoomTarget, number>[] = preferred ? [preferred, "page", "width", "height"] : ["page", "width", "height"];
  return order.find(near) ?? null;
}
