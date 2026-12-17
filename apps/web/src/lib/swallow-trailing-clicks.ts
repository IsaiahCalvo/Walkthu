/**
 * After a dialog or menu closes on a click, the second click of a
 * double-click lands on whatever was behind it (tester report #513: a
 * double-clicked Delete deleted the walk, then opened the card behind the
 * dialog). For a moment after the close, about one double-click's length,
 * this drops the second click of a double-click (the browser counts it:
 * `detail` 2 or more), so that leftover click goes nowhere. A fresh single
 * click, such as the confirm box's own button right after a menu row, still
 * goes through.
 *
 * Call it from the click that closes. Listeners added while that click is
 * dispatching never see it, so the click itself still runs.
 */
export const TRAILING_CLICK_MS = 400;

const PRESS_EVENTS = ["mousedown", "mouseup", "click", "dblclick"] as const;

let releaseAt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function drop(event: Event) {
  if (Date.now() >= releaseAt) return;
  if (event.type !== "dblclick" && !((event as MouseEvent).detail >= 2)) return;
  event.stopPropagation();
  event.preventDefault();
}

function remove() {
  timer = null;
  // The window can be gone by the time the timer fires (a closed test page).
  if (typeof window === "undefined") return;
  for (const type of PRESS_EVENTS) window.removeEventListener(type, drop, true);
}

export function swallowTrailingClicks(ms: number = TRAILING_CLICK_MS) {
  if (typeof window === "undefined") return;
  releaseAt = Date.now() + ms;
  if (timer) clearTimeout(timer);
  else for (const type of PRESS_EVENTS) window.addEventListener(type, drop, true);
  timer = setTimeout(remove, ms);
}
