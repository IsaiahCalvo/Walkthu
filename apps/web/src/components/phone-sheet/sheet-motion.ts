/**
 * The phone sheet's motion, after Survey's (src/mobile/useMobileSheetMotion.js,
 * owner rulings 2026-09-17 to 2026-12-08). Pure numbers and DOM helpers; the
 * component (phone-sheet.tsx) and the side panel's swipe (floor-rail) share
 * them, so a sheet and a panel let go of a finger the same way.
 *
 *  - It rises over SHEET_OPEN_MS on the iOS sheet curve and leaves over
 *    SHEET_CLOSE_MS on the same curve, at full opacity.
 *  - Let go after a drag, it settles on a critically damped spring that
 *    starts at the finger's own speed (no speed step at the hand-off, no
 *    bounce at the end), precomputed into Web Animation keyframes so it runs
 *    on the compositor.
 *  - A browse sheet has two heights, Standard and Full. A pull up goes to
 *    Full; from Full a pull down steps to Standard, and the next one closes.
 */

export { SHEET_CLOSE_MS, SHEET_EASE, SHEET_OPEN_MS, SHEET_SWAP_MS } from "@/lib/motion";

/* The numbers and rules below are Survey's own, copied byte for byte into
 * vendor/survey-viewer (KAL-966): change them in Survey's
 * src/mobile/sheetMotionMath.js, then run scripts/sync-survey-viewer.mjs. */
import {
  chooseSheetRelease,
  SHEET_DETENT_FULL,
  SHEET_DETENT_STANDARD,
  SHEET_DISMISS_DY,
  SHEET_DISMISS_VY,
  springKeyframes as surveySpringKeyframes,
} from "@/vendor/survey-viewer/src/mobile/sheetMotionMath";

export {
  /** px of downward travel that closes the sheet on release. */
  SHEET_DISMISS_DY,
  /** px/ms: a downward flick at least this fast closes it. */
  SHEET_DISMISS_VY,
  /** A finger must move this far before the sheet follows it. */
  SHEET_SLOP_PX,
  /** How far ahead (ms of the finger's speed) a release looks for the nearest height. */
  SHEET_PROJECT_MS,
  /** Samples older than this don't count toward a flick's speed. */
  SHEET_VELOCITY_STALE_MS,
  /** The spring: ~300ms for a 270px Standard to Full move. */
  SHEET_SPRING_OMEGA,
  SHEET_SPRING_MIN_MS,
  SHEET_SPRING_MAX_MS,
} from "@/vendor/survey-viewer/src/mobile/sheetMotionMath";

export type Detent = "standard" | "full";

/** What a release does for a one-height sheet, from how far and how fast it was pulled down. */
export function releaseOutcome(dy: number, vy: number): "close" | "settle" {
  if (vy >= SHEET_DISMISS_VY) return "close";
  if (vy <= -SHEET_DISMISS_VY) return "settle";
  return dy >= SHEET_DISMISS_DY ? "close" : "settle";
}

/**
 * Where a released drag goes (Survey's chooseSheetRelease). `top` is where
 * the sheet's top edge is now, `topStandard` / `topFull` where it rests at
 * each height, `start` the height the drag began at. From Full a pull down
 * only steps to Standard, however hard; a one-height sheet only closes or
 * settles.
 */
export function chooseRelease({
  expandable,
  start,
  top,
  topStandard,
  topFull,
  vy,
}: {
  expandable: boolean;
  start: Detent;
  top: number;
  topStandard: number;
  topFull: number;
  vy: number;
}): "close" | Detent {
  const drag = { start: start === "full" ? SHEET_DETENT_FULL : SHEET_DETENT_STANDARD, top, topStandard, topFull };
  const outcome = chooseSheetRelease(drag, vy, expandable);
  if (outcome === "close") return "close";
  return outcome === SHEET_DETENT_FULL ? "full" : "standard";
}

/**
 * A critically damped spring from `from` to `to` px, starting at `velocity`
 * px/ms, sampled at 60fps into points (Survey's springKeyframes). No point
 * goes below `min`.
 */
export function springKeyframes(
  from: number,
  to: number,
  velocity = 0,
  options: { omega?: number; min?: number } = {},
): { points: Array<{ y: number; offset: number }>; ms: number } {
  const { points, ms } = surveySpringKeyframes(from, to, velocity, options);
  return { points, ms };
}

/**
 * Settles `element` on the spring from `from` to `to` (px along `axis`),
 * starting at `velocity`. The resting value is written first, so the end of
 * the animation (or a browser without Web Animations) leaves it there.
 */
export function springTo(
  element: HTMLElement,
  from: number,
  to: number,
  velocity: number,
  { axis = "y", reduced = false, onDone }: { axis?: "x" | "y"; reduced?: boolean; onDone?: () => void } = {},
): Animation | null {
  const write = (v: number) => (axis === "y" ? `translateY(${v}px)` : `translateX(${v}px)`);
  element.style.transition = "none";
  element.style.transform = to === 0 ? (axis === "y" ? "translateY(0)" : "translateX(0)") : write(to);
  if (reduced || typeof element.animate !== "function" || Math.abs(from - to) < 0.5) {
    onDone?.();
    return null;
  }
  const { points, ms } = springKeyframes(from, to, velocity);
  const animation = element.animate(
    points.map(({ y, offset }) => ({ transform: write(y), offset })),
    { duration: ms, easing: "linear" },
  );
  animation.onfinish = () => onDone?.();
  return animation;
}

/** How far down (or across) `element` is drawn right now, in px, or null. */
export function currentTranslate(element: HTMLElement, axis: "x" | "y" = "y"): number | null {
  const value = getComputedStyle(element).transform;
  if (!value || value === "none") return 0;
  const matrix = value.match(/^matrix\(([^)]+)\)$/);
  if (matrix) {
    const v = Number(matrix[1]!.split(",")[axis === "y" ? 5 : 4]);
    return Number.isFinite(v) ? v : null;
  }
  const matrix3d = value.match(/^matrix3d\(([^)]+)\)$/);
  if (matrix3d) {
    const v = Number(matrix3d[1]!.split(",")[axis === "y" ? 13 : 12]);
    return Number.isFinite(v) ? v : null;
  }
  const px = value.match(axis === "y" ? /^translateY\((-?[\d.]+)px\)$/ : /^translateX\((-?[\d.]+)px\)$/);
  return px ? Number(px[1]) : null;
}

/** A field you type into, whose typing must end before its sheet goes. */
const EDITABLE = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * Survey's commitTypingIn (KAL-461): closing a sheet first ends the typing in
 * it. On an iPhone a tap on the dim or a swipe doesn't take the focus from
 * the field, so a field that saves when you leave it (X, Y, W, H) never
 * heard that you left. Returns true when it ended something.
 */
export function commitTypingIn(container: Element | null): boolean {
  if (!container || typeof document === "undefined") return false;
  const active = document.activeElement as HTMLElement | null;
  if (!active || active === document.body || !container.contains(active)) return false;
  if (!active.matches(EDITABLE)) return false;
  active.blur();
  return true;
}

/** Controls with a drag of their own: a touch that starts on one is theirs, never the sheet's. */
const FOREIGN_GESTURE_SELECTOR = [
  "[data-drag-handle]",
  "[data-drag-rearrange-handle]",
  '[aria-roledescription="sortable"]',
  "[data-sheet-no-drag]",
  'input[type="range"]',
  '[role="slider"]',
].join(",");

/** Is a touch at `target` someone else's gesture (a grip, a slider, the caret)? */
export function isForeignGesture(target: Element | null, sheet: Element, stopAt?: Element | null): boolean {
  if (!target) return true;
  const foreign = target.closest(FOREIGN_GESTURE_SELECTOR);
  if (foreign && sheet.contains(foreign)) return true;
  const doc = sheet.ownerDocument;
  if (target === doc.activeElement && target.matches(EDITABLE)) return true;
  const view = doc.defaultView;
  for (let el: Element | null = target; el && el !== sheet; el = el.parentElement) {
    if (stopAt && el === stopAt) break;
    if (view?.getComputedStyle(el).touchAction === "none") return true;
  }
  return false;
}

/** The scrolling lists between `target` and `sheet`, innermost first. */
export function scrollersBetween(target: Element | null, sheet: Element, axis: "x" | "y" = "y"): HTMLElement[] {
  const view = sheet.ownerDocument.defaultView;
  const list: HTMLElement[] = [];
  for (let el = target as HTMLElement | null; el && el !== sheet; el = el.parentElement) {
    const style = view?.getComputedStyle(el);
    const overflow = axis === "y" ? style?.overflowY : style?.overflowX;
    const scrolls =
      axis === "y" ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1;
    if ((overflow === "auto" || overflow === "scroll" || overflow === "overlay") && scrolls) list.push(el);
  }
  return list;
}

/** Swallows the click that follows a real drag (so a drag that ends on a row doesn't press it). */
export function swallowNextClick(doc: Document) {
  const until = performance.now() + 450;
  const swallow = (event: Event) => {
    doc.removeEventListener("click", swallow, true);
    if (performance.now() > until) return;
    event.stopPropagation();
    event.preventDefault();
  };
  doc.addEventListener("click", swallow, true);
  window.setTimeout(() => doc.removeEventListener("click", swallow, true), 500);
}
