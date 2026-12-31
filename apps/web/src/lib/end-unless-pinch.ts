/** The pages. What lies over them (a card, a menu) is no part of it. */
export const PAGES = '[data-testid="viewer-viewport"]';
const TAP_LANDS_MS = 350; // An iPhone sends no click for plain content.

/** The finger whose lift would end things, while it is down. */
let first: { press: PointerEvent; ends: (() => void)[]; letGo: () => void } | null = null;

/**
 * A press outside a text box ends the typing, and one outside an open comment
 * shuts it. A finger may be the first of two that zoom, and a zoom ends
 * nothing: what one finger ends, it ends when it lifts alone. On a button
 * beside the pages it ends once the tap has landed, just before the button
 * hears it: an iPhone gives no tap to a button when the page changes while the
 * finger is on it, so Pan pressed while typing only put the keyboard away.
 */
export function endUnlessPinch(press: PointerEvent, end: () => void) {
  const beside = press.target instanceof Element && !press.target.closest(PAGES);
  if (press.pointerType !== "touch" && !(beside && press.pointerType === "pen")) {
    end();
    return;
  }
  if (first?.press === press) {
    first.ends.push(end);
    return;
  }
  if (first && first.press.pointerId !== press.pointerId && !press.isPrimary) return; // The second finger of a zoom.
  first?.letGo();
  let alone = true;
  const ends = [end];
  const onSecond = (next: PointerEvent) => {
    if (next.pointerId !== press.pointerId) alone = false;
  };
  const letGo = () => {
    first = null;
    window.removeEventListener("pointerdown", onSecond, true);
    window.removeEventListener("pointerup", onLift, true);
    window.removeEventListener("pointercancel", onLift, true);
  };
  const onLift = (next: PointerEvent) => {
    if (next.pointerId !== press.pointerId) return;
    // The page engine calls off the first finger as the second comes down, and
    // that second press is heard once more after it: it is still no first one.
    if (!alone && next.type === "pointercancel") return;
    letGo();
    if (!alone) return;
    const runAll = () => {
      for (const run of ends) run();
    };
    if (beside && next.type === "pointerup") whenTapLands(runAll);
    else runAll();
  };
  first = { press, ends, letGo };
  window.addEventListener("pointerdown", onSecond, true);
  window.addEventListener("pointerup", onLift, true);
  window.addEventListener("pointercancel", onLift, true);
}

function whenTapLands(run: () => void) {
  const land = () => {
    window.clearTimeout(timer);
    window.removeEventListener("click", land, true);
    window.removeEventListener("pointerdown", land, true);
    run();
  };
  const timer = window.setTimeout(land, TAP_LANDS_MS);
  window.addEventListener("click", land, true);
  window.addEventListener("pointerdown", land, true);
}
