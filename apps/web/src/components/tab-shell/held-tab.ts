import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import { LONG_PRESS_MS } from "@/components/viewer/touch-long-press";

/** A finger still for this long lifts a tab (Survey's TabBar.jsx). */
export const TAB_LIFT_MS = 160;

/** Less than this is a finger at rest (the lift's own tolerance is 5). */
const STILL_PX = 6;

/**
 * What a finger that lifted a tab and never moved it meant. From the
 * lift on the tab hears no click: without this a tap that rested a moment too
 * long did nothing at all. Held on, it is the long press that stands for a
 * right click, which an iPad never sends.
 */
export function heldTab(
  { activatorEvent, delta }: Pick<DragEndEvent, "activatorEvent" | "delta">,
  /** Since the lift. */
  liftedFor: number,
  liftMs = TAB_LIFT_MS,
): "open" | "menu" | null {
  if (!activatorEvent.type.startsWith("touch")) return null;
  if (Math.hypot(delta.x, delta.y) >= STILL_PX) return null;
  return liftMs + liftedFor < LONG_PRESS_MS ? "open" : "menu";
}

/**
 * A finger let go in the very moment of the lift, before dnd-kit has measured:
 * it then ends the lift and tells nobody, and the click is gone too. So the
 * tap was lost and the row stayed lifted. Called at the lift; `lost` runs when
 * the finger is up and `ended` still says no.
 */
export function watchLostEnd({ activatorEvent }: Pick<DragStartEvent, "activatorEvent">, ended: () => boolean, lost: () => void) {
  if (!activatorEvent.type.startsWith("touch")) return;
  const over = new AbortController();
  const up = () => {
    over.abort();
    // dnd-kit's own end runs behind this one.
    setTimeout(() => {
      if (!ended()) lost();
    });
  };
  window.addEventListener("touchend", up, { capture: true, signal: over.signal });
  window.addEventListener("touchcancel", up, { capture: true, signal: over.signal });
}
