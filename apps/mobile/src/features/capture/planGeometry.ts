/** Same drawing units as the web pin. The visible marker follows page zoom. */
export const NODE = 22;

/** Extra touch room, independent of the page zoom. A 22-point dot at fit
 * gets a 44-point target, without a 55-point invisible margin at 5x. */
export function nodeHitSlop(zoom: number) {
  "worklet";
  return (44 - NODE) / 2 / Math.max(1, zoom);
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
  max = MAX_PLAN_ZOOM,
) {
  "worklet";
  const scale = Math.min(max, Math.max(min, requestedScale));
  const ratio = scale / (current.scale > 0 ? current.scale : 1);
  return {
    scale,
    x: focal.x - (focal.x - current.x) * ratio,
    y: focal.y - (focal.y - current.y) * ratio,
  };
}

/**
 * What the pan, pinch and their settle move. `width` and `height` are the
 * moved content at scale 1. A page column also gives its pages' own width
 * (`pageWidth`, centred in `width`) and Survey's side margin `pad`, which
 * stays the same on screen at every zoom (Survey's column is
 * max(view, widest page * zoom + 2 * padX) wide, utils/pdfPageColumn.js
 * resolveDocumentScrollLeftMax; PdfjsViewerContainer MOBILE_PAD_X 14).
 */
export type PlanNav = { width: number; height: number; pageWidth?: number; pad?: number };

/**
 * Whether the pages fit across the view at `scale` (Survey's
 * docs/VIEWER-PAN-ZOOM-RULES.md rule 1: the widest page fits, so nothing
 * moves or stretches sideways, and a pinch zooms about the centre line).
 */
export function fitsSideways(scale: number, page: PlanNav, viewport: { width: number }) {
  "worklet";
  // Same test as planLimits: a page column fits with its side margins.
  if (page.pageWidth === undefined) return page.width * scale <= viewport.width;
  return page.pageWidth * scale + 2 * Math.max(0, page.pad ?? 0) <= viewport.width;
}

/** Where the content may rest at `scale`: the least and most x and y. */
export function planLimits(scale: number, page: PlanNav, viewport: { width: number; height: number }) {
  "worklet";
  const freeY = viewport.height - page.height * scale;
  let minX: number, maxX: number;
  if (page.pageWidth === undefined) {
    const freeX = viewport.width - page.width * scale;
    minX = freeX >= 0 ? freeX / 2 : freeX;
    maxX = freeX >= 0 ? freeX / 2 : 0;
  } else {
    const shown = page.pageWidth * scale;
    const pad = Math.max(0, page.pad ?? 0);
    const left = (page.width - page.pageWidth) / 2 * scale;
    if (shown + 2 * pad <= viewport.width) {
      minX = maxX = (viewport.width - page.width * scale) / 2;
    } else {
      // The page's left edge sits between `pad` from the view's left and
      // `pad` from its right, on screen, at any zoom.
      minX = viewport.width - pad - shown - left;
      maxX = pad - left;
    }
  }
  return { minX, maxX, minY: freeY >= 0 ? freeY / 2 : freeY, maxY: freeY >= 0 ? freeY / 2 : 0 };
}

export function boundPlan(
  transform: { scale: number; x: number; y: number },
  page: PlanNav,
  viewport: { width: number; height: number },
) {
  "worklet";
  const limits = planLimits(transform.scale, page, viewport);
  return {
    scale: transform.scale,
    x: Math.min(limits.maxX, Math.max(limits.minX, transform.x)),
    y: Math.min(limits.maxY, Math.max(limits.minY, transform.y)),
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
