/**
 * Keeps a field above an on-screen keyboard by scrolling the boxes around it.
 *
 * On a phone the keyboard slides over the bottom of the page and the visual
 * viewport shrinks to the strip above it. A text box low on the plan sat under
 * the keyboard while you typed (KAL-959). This scrolls the field's own scroll
 * containers (the plan's scroller) by the smallest amount that brings its
 * bottom, plus a margin, above the keyboard, the same idea as Survey's
 * revealAboveKeyboard (src/mobile/keyboardViewport.js). The app's frame never
 * moves: the field is focused with preventScroll, so WebKit does not pan.
 */

type RevealWindow = Pick<Window, "innerHeight" | "getComputedStyle"> & {
  visualViewport?: Pick<VisualViewport, "height" | "offsetTop"> | null;
};

/** Bottom of the part of the window the keyboard leaves visible, in CSS px. */
export function visibleBottomPx(win: RevealWindow): number {
  const vv = win.visualViewport;
  if (!vv || !(vv.height > 0)) return win.innerHeight;
  return Math.min(win.innerHeight, vv.offsetTop + vv.height);
}

function scrollsY(el: Element, win: RevealWindow): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  const overflowY = win.getComputedStyle(el).overflowY;
  return overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
}

/**
 * Scrolls `field`'s scrollable ancestors so its bottom sits `marginPx` above
 * the keyboard. A field taller than the visible strip keeps its top in view
 * instead. Returns how far it scrolled in total (0 when nothing was covered).
 */
export function revealAboveKeyboard(
  field: Element,
  options: { win?: RevealWindow; marginPx?: number } = {},
): number {
  const win = options.win ?? (typeof window !== "undefined" ? window : null);
  if (!win) return 0;
  const margin = options.marginPx ?? 16;
  const bottom = visibleBottomPx(win);
  if (!(bottom < win.innerHeight - 1)) return 0;
  const top = win.visualViewport?.offsetTop ?? 0;
  const rect = field.getBoundingClientRect();
  let needed = rect.bottom + margin - bottom;
  // Never push the field's top out of the strip above the keyboard.
  needed = Math.min(needed, rect.top - (top + margin));
  if (!(needed > 0.5)) return 0;
  let moved = 0;
  for (let el = field.parentElement; el && needed > 0.5; el = el.parentElement) {
    if (!scrollsY(el, win)) continue;
    const room = el.scrollHeight - el.clientHeight - el.scrollTop;
    const step = Math.min(needed, room);
    if (step <= 0) continue;
    el.scrollTop += step;
    moved += step;
    needed -= step;
  }
  return moved;
}
