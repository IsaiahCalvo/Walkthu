/**
 * A drag ends where the finger, pen or mouse lifts (KAL-1048; the same as
 * Plot's `src/shell/lift-move.ts`). On a busy computer a quick stroke can lift
 * well past the last move the browser told of, and only the lift knows the last
 * spot, so a pen stroke stopped short. The lift is told as a move first, and
 * every drag hears it the usual way. A press that never moved stays a tap: a
 * finger slips a little on every tap.
 */
import { flushSync } from "react-dom";

type Held = { x: number; y: number; moved: boolean; last: PointerEvent };

/** True when the lift is past the last move told, in a drag that did move. */
export function missedMove(
  from: { x: number; y: number; moved: boolean } | undefined,
  lift: { clientX: number; clientY: number },
): boolean {
  return Boolean(from?.moved) && (from!.x !== lift.clientX || from!.y !== lift.clientY);
}

/** The move the lift stands for. Pressure is the last real one: a lift presses with nothing. */
export function moveForLift(lift: PointerEvent, last: PointerEvent): PointerEvent {
  return new PointerEvent("pointermove", {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    pointerId: lift.pointerId,
    pointerType: lift.pointerType,
    isPrimary: lift.isPrimary,
    button: -1,
    buttons: last.buttons,
    clientX: lift.clientX,
    clientY: lift.clientY,
    screenX: lift.screenX,
    screenY: lift.screenY,
    ctrlKey: lift.ctrlKey,
    shiftKey: lift.shiftKey,
    altKey: lift.altKey,
    metaKey: lift.metaKey,
    pressure: last.pressure,
    width: last.width,
    height: last.height,
    tiltX: last.tiltX,
    tiltY: last.tiltY,
  });
}

/** Once per page, before anything else listens for a lift. */
export function installLiftMove(): void {
  const held = new Map<number, Held>();
  window.addEventListener("pointerdown", (event) => {
    held.set(event.pointerId, { x: event.clientX, y: event.clientY, moved: false, last: event });
  }, true);
  window.addEventListener("pointermove", (event) => {
    const at = held.get(event.pointerId);
    if (!at) return;
    if (event.clientX !== at.x || event.clientY !== at.y) at.moved = true;
    at.x = event.clientX;
    at.y = event.clientY;
    at.last = event;
  }, true);
  window.addEventListener("pointercancel", (event) => void held.delete(event.pointerId), true);
  window.addEventListener("pointerup", (event) => {
    const at = held.get(event.pointerId);
    held.delete(event.pointerId);
    const { target } = event;
    if (!event.isTrusted || !at || !target || !missedMove(at, event)) return;
    // The lift's own handlers read what the move drew, so it is drawn first.
    flushSync(() => void target.dispatchEvent(moveForLift(event, at.last)));
  }, true);
}
