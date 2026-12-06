// The Node tool places a Node on pointerdown and opens its card. A finger tap
// then fires a click at whatever sits under the finger when it lifts, which
// is the Node just placed, and that click toggles the new card shut (#713).
// A mouse click goes to the overlay instead (its mousedown and mouseup land on
// different elements), so only a touch or pen press arms this guard.
//
// The guard swallows one click, and only if it lands on a Node, close to the
// press, soon after it. Any other click disarms it untouched.

export const PLACED_NODE_TAP_CLICK_MS = 800;
export const PLACED_NODE_TAP_SLOP_PX = 16;

export function shouldGuardPlacedNodeTap(pointerType: string): boolean {
  return pointerType !== "mouse";
}

export function swallowTapClickOnPlacedNode({
  clientX,
  clientY,
  target = window,
  now = () => performance.now(),
}: {
  clientX: number;
  clientY: number;
  target?: Window;
  now?: () => number;
}): () => void {
  const until = now() + PLACED_NODE_TAP_CLICK_MS;
  let armed = true;
  const disarm = () => {
    if (!armed) return;
    armed = false;
    target.removeEventListener("click", onClick, true);
    target.clearTimeout(timer);
  };
  function onClick(event: MouseEvent) {
    disarm();
    if (now() > until) return;
    if (Math.hypot(event.clientX - clientX, event.clientY - clientY) > PLACED_NODE_TAP_SLOP_PX) {
      return;
    }
    const hit = event.target instanceof Element ? event.target : null;
    if (!hit?.closest("[data-pin-id]")) return;
    event.preventDefault();
    event.stopPropagation();
  }
  // Capture on the window runs before React's root listener sees the click.
  target.addEventListener("click", onClick, true);
  const timer = target.setTimeout(disarm, PLACED_NODE_TAP_CLICK_MS);
  return disarm;
}
