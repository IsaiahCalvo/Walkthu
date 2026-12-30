/**
 * A press outside a text box ends the typing. A finger may be the first of two
 * that zoom, and a zoom ends nothing: its typing ends when it lifts alone.
 */
export function endTypingUnlessPinch(event: PointerEvent, end: () => void) {
  if (event.pointerType !== "touch") {
    end();
    return;
  }
  // The second finger of a zoom.
  if (!event.isPrimary) return;
  const stop = () => {
    window.removeEventListener("pointerdown", onSecond, true);
    window.removeEventListener("pointerup", onLift, true);
    window.removeEventListener("pointercancel", onLift, true);
  };
  const onSecond = (next: PointerEvent) => {
    if (next !== event) stop();
  };
  const onLift = (next: PointerEvent) => {
    if (next.pointerId !== event.pointerId) return;
    stop();
    end();
  };
  window.addEventListener("pointerdown", onSecond, true);
  window.addEventListener("pointerup", onLift, true);
  window.addEventListener("pointercancel", onLift, true);
}
