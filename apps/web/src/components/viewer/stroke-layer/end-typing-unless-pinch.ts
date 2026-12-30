/** The finger whose lift would end the typing, while it is down. */
let first: { id: number; letGo: () => void } | null = null;

/**
 * A press outside a text box ends the typing. A finger may be the first of two
 * that zoom, and a zoom ends nothing: its typing ends when it lifts alone.
 */
export function endTypingUnlessPinch(event: PointerEvent, end: () => void) {
  if (event.pointerType !== "touch") {
    end();
    return;
  }
  if (first && first.id !== event.pointerId && !event.isPrimary) return; // The second finger of a zoom.
  first?.letGo();
  let alone = true;
  const onSecond = (next: PointerEvent) => {
    if (next.pointerId !== event.pointerId) alone = false;
  };
  const letGo = () => {
    first = null;
    window.removeEventListener("pointerdown", onSecond, true);
    window.removeEventListener("pointerup", onLift, true);
    window.removeEventListener("pointercancel", onLift, true);
  };
  const onLift = (next: PointerEvent) => {
    if (next.pointerId !== event.pointerId) return;
    // The page engine calls off the first finger as the second comes down, and
    // that second press is heard once more after it: it is still no first one.
    if (!alone && next.type === "pointercancel") return;
    letGo();
    if (alone) end();
  };
  first = { id: event.pointerId, letGo };
  window.addEventListener("pointerdown", onSecond, true);
  window.addEventListener("pointerup", onLift, true);
  window.addEventListener("pointercancel", onLift, true);
}
