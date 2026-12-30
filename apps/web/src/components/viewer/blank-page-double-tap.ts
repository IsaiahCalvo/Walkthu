import { findFitPageRect, fitTransformForPage, FIT_MARGIN_PX } from "./viewer-fit";
import { clampTransform, MAX_SCALE, phoneTopInset, type ViewerTransform } from "./viewer-transform";

type Tap = { page: HTMLElement; x: number; y: number; time: number };
type Options = {
  layer: () => HTMLElement | null;
  size: () => { w: number; h: number };
  transform: () => ViewerTransform;
  reject: (contact: { width: number; height: number }) => boolean;
  apply: (value: ViewerTransform, mode: "fit-page" | "custom") => void;
};

// In Pan, painted SVG marks let touches through to the sheet. Use the
// same geometric hit test as selection, even when the DOM target is blank.
type HitTest = (x: number, y: number, pointerType: string) => string | null;
const markHits = new WeakMap<HTMLElement, HitTest>();
export function registerPageMarkHits(page: HTMLElement, hit: HitTest) {
  markHits.set(page, hit);
  return () => { if (markHits.get(page) === hit) markHits.delete(page); };
}
/** The mark a press at this screen point picks under Pan, if any. */
export function pageMarkAt(page: HTMLElement | null | undefined, x: number, y: number, pointerType: string) {
  return (page && markHits.get(page)?.(x, y, pointerType)) || null;
}

// Only installed in Pan. The drawing layer keeps its own two-tap text edits.
export function installBlankPageDoubleTap(host: HTMLElement, options: Options) {
  let first: Tap | null = null;
  let down: Tap | null = null;
  const clear = () => { first = down = null; };
  const start = (event: TouchEvent) => {
    const target = event.target;
    const page = target instanceof Element ? target.closest<HTMLElement>("[data-page-key]") : null;
    const touch = event.touches[0];
    if (!page || !(target instanceof Element) || event.touches.length !== 1 || !touch ||
        (touch as Touch & { touchType?: string }).touchType === "stylus" ||
        options.reject({ width: touch.radiusX * 2, height: touch.radiusY * 2 }) ||
        target.closest("button,input,a,textarea,select,[contenteditable],[data-no-pan],[data-pin-id],[data-annotation-id],[data-stroke-hit-segment],[data-selection-handle],[data-box-move-grip],[data-poly-vertex],[data-add-vertex],[data-pdf-imported-annotation-id]")) {
      clear();
      return;
    }
    down = { page, x: touch.clientX, y: touch.clientY, time: event.timeStamp };
  };
  const moved = (touch: Touch) => !down || Math.hypot(touch.clientX - down.x, touch.clientY - down.y) > 9;
  const move = (event: TouchEvent) => {
    if (event.touches.length !== 1 || moved(event.touches[0])) clear();
  };
  const end = (event: TouchEvent) => {
    const tap = down;
    if (!tap || event.touches.length || !event.changedTouches.length || moved(event.changedTouches[0]) ||
        event.timeStamp - tap.time > 300 || options.reject({ width: 0, height: 0 })) {
      clear();
      return;
    }
    const hit = markHits.get(tap.page);
    const release = event.changedTouches[0];
    if (hit && (hit(tap.x, tap.y, "touch") || hit(release.clientX, release.clientY, "touch"))) {
      clear();
      return;
    }
    down = null;
    if (!first || first.page !== tap.page || tap.time - first.time > 320 ||
        Math.hypot(first.x - tap.x, first.y - tap.y) > 24) {
      first = tap;
      return;
    }
    clear();
    const layer = options.layer();
    const prev = options.transform();
    if (!layer || !layer.contains(tap.page)) return;
    const rect = findFitPageRect(host, layer, prev.scale, tap.page.dataset.pageKey ?? null);
    if (!rect) return;
    const viewport = { w: host.clientWidth, h: host.clientHeight };
    const size = options.size();
    const top = phoneTopInset(viewport.w);
    const fit = fitTransformForPage("fit-page", viewport, size, rect, FIT_MARGIN_PX, top);
    if (!fit) return;
    if (prev.scale > fit.scale * 1.02) {
      options.apply(fit, "fit-page");
      return;
    }
    const bounds = host.getBoundingClientRect();
    const x = tap.x - bounds.left;
    const y = tap.y - bounds.top;
    const scale = Math.min(MAX_SCALE, 2 * fit.scale);
    const next = { scale, tx: x - (x - prev.tx) * scale / prev.scale, ty: y - (y - prev.ty) * scale / prev.scale };
    options.apply(clampTransform(next, viewport.w, viewport.h, size.w, size.h, 0, top), "custom");
  };
  // Run after the document capture listener has flushed its last pan frame.
  host.addEventListener("touchstart", start, { passive: true, capture: true });
  host.addEventListener("touchmove", move, { passive: true, capture: true });
  host.addEventListener("touchend", end, { passive: true, capture: true });
  host.addEventListener("touchcancel", clear, true);
  host.ownerDocument.defaultView?.addEventListener("blur", clear);
  return () => {
    host.removeEventListener("touchstart", start, true);
    host.removeEventListener("touchmove", move, true);
    host.removeEventListener("touchend", end, true);
    host.removeEventListener("touchcancel", clear, true);
    host.ownerDocument.defaultView?.removeEventListener("blur", clear);
  };
}
