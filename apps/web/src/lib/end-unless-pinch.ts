/** The finger whose lift would end things, while it is down. */
let first: { press: PointerEvent; ends: (() => void)[]; letGo: () => void } | null = null;

/**
 * A press outside a text box ends the typing, and one outside an open comment
 * shuts it. A finger may be the first of two that zoom, and a zoom ends
 * nothing: what one finger ends, it ends when it lifts alone.
 */
export function endUnlessPinch(press: PointerEvent, end: () => void) {
  if (press.pointerType !== "touch") {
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
    if (alone) for (const run of ends) run();
  };
  first = { press, ends, letGo };
  window.addEventListener("pointerdown", onSecond, true);
  window.addEventListener("pointerup", onLift, true);
  window.addEventListener("pointercancel", onLift, true);
}
