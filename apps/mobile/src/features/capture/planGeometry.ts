export const PLAN_MIN_ZOOM = 1;
export const PLAN_MAX_ZOOM = 5;
export const PLAN_GAP = 12;
const TOOLBAR_ZOOM_STEP = 1.2;

export type PlanZoomAction = "in" | "out" | "fit-page" | "fit-width" | "fit-height";

/** The largest page of this shape that fits the box, leaving `gap` on every side. */
export function fitPage(box: { width: number; height: number }, aspect: number, gap = 0) {
  const width = Math.max(box.width - gap * 2, 1);
  const height = Math.max(box.height - gap * 2, 1);
  if (width / height > aspect) return { width: Math.round(height * aspect), height: Math.round(height) };
  return { width: Math.round(width), height: Math.round(width / aspect) };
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
) {
  "worklet";
  const scale = Math.min(PLAN_MAX_ZOOM, Math.max(PLAN_MIN_ZOOM, requestedScale));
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

/** Apply a toolbar step at the center or fit the page to the selected dimension. */
export function zoomFromToolbar(
  action: PlanZoomAction,
  current: { scale: number; x: number; y: number },
  zoomTarget: number,
  page: { width: number; height: number },
  viewport: { width: number; height: number },
) {
  const scales = {
    in: zoomTarget * TOOLBAR_ZOOM_STEP,
    out: zoomTarget / TOOLBAR_ZOOM_STEP,
    "fit-page": PLAN_MIN_ZOOM,
    "fit-width": (viewport.width - PLAN_GAP * 2) / page.width,
    "fit-height": (viewport.height - PLAN_GAP * 2) / page.height,
  };
  const center = { x: viewport.width / 2, y: viewport.height / 2 };
  const next = zoomAt(current, center, scales[action]);
  return boundPlan(next, page, viewport);
}
