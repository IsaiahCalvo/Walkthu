/**
 * One tooltip for the whole app (docs/suite/SUITE-RULES.md, "One look for
 * every control"; the behaviour is Survey's docs/TOOLTIP-RULES.md).
 *
 * How a control gets one: `data-tip="Zoom in"`, or a plain `title="Zoom in"`.
 * A `title` is taken off the element the first time the pointer or focus
 * reaches it and kept as `data-tip`, so the browser's own late, OS-styled
 * tooltip never shows and never stacks on ours. A button with an icon and no
 * words needs neither: its `aria-label` is its hint. `data-tip=""` turns the
 * hint off. `data-tip-side` picks "below", "above", "left" or "right";
 * without it the side with room wins.
 *
 * The rules:
 * - Wait once, then show the rest at once: the first chip waits
 *   TOOLTIP_DELAY_MS; one hovered within TOOLTIP_WARM_MS of the last hiding
 *   shows with no wait.
 * - Keyboard focus shows the chip at once. Escape hides it.
 * - Touch and pen never raise a chip, and neither does a mouse-type event on
 *   a device with no way to hover (a phone, or a phone emulated with touch).
 * - A press hides the chip until the pointer leaves the control, so it never
 *   sits over the menu the control just opened.
 * - The chip is aria-hidden. A control named only by its `title` gets that
 *   text as its `aria-label` when the title is taken.
 */

export const TOOLTIP_DELAY_MS = 400;
export const TOOLTIP_WARM_MS = 600;
// Survey's Tooltip sits 10px above or below its control, 8px to a side (KAL-851).
const GAP = 8;
const GAP_VERTICAL = 10;
const EDGE = 6;

export type TooltipSide = "below" | "above" | "left" | "right";

type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };

/** The side with room: out from a rail, up from a bottom bar, else below. */
export function pickTooltipSide(rect: Rect, viewport: { width: number; height: number }): TooltipSide {
  const narrow = rect.width <= 64;
  if (narrow && rect.left < 56) return "right";
  if (narrow && viewport.width - rect.right < 56) return "left";
  if (viewport.height - rect.bottom < 72) return "above";
  return "below";
}

/** Where the chip's top-left corner goes, kept on screen. */
export function placeTooltip(
  rect: Rect,
  chip: { width: number; height: number },
  viewport: { width: number; height: number },
  side: TooltipSide,
): { left: number; top: number } {
  let left: number;
  let top: number;
  if (side === "below" || side === "above") {
    left = rect.left + rect.width / 2 - chip.width / 2;
    top = side === "below" ? rect.bottom + GAP_VERTICAL : rect.top - GAP_VERTICAL - chip.height;
  } else {
    top = rect.top + rect.height / 2 - chip.height / 2;
    left = side === "right" ? rect.right + GAP : rect.left - GAP - chip.width;
  }
  const maxLeft = Math.max(EDGE, viewport.width - chip.width - EDGE);
  const maxTop = Math.max(EDGE, viewport.height - chip.height - EDGE);
  return {
    left: Math.round(Math.min(Math.max(EDGE, left), maxLeft)),
    top: Math.round(Math.min(Math.max(EDGE, top), maxTop)),
  };
}

const SIDES = new Set<string>(["below", "above", "left", "right"]);

/** Takes a native title off the element and keeps it as data-tip. */
function adoptTitle(element: Element) {
  const title = element.getAttribute("title");
  if (title === null) return;
  element.removeAttribute("title");
  if (!title.trim()) return;
  element.setAttribute("data-tip", title);
  const named =
    element.hasAttribute("aria-label") ||
    element.hasAttribute("aria-labelledby") ||
    (element.textContent ?? "").trim().length > 0;
  if (!named) element.setAttribute("aria-label", title);
}

// A control with an icon and no words is named by its aria-label alone, so
// that name is its hint. Switches and tick boxes sit beside their own words.
const ICON_CONTROL = 'button:not([role]), a[href]:not([role]), [role="button"], [role="tab"]';

/** The hint an element carries: its data-tip, else an icon control's name. */
function tipText(element: Element): string {
  const own = element.getAttribute("data-tip");
  if (own !== null) return own.trim();
  if (!element.matches(ICON_CONTROL)) return "";
  // A glyph, an initial or a count ("×", "W", "12") is not a name.
  if ((element.textContent ?? "").trim().length > 2) return "";
  return element.getAttribute("aria-label")?.trim() ?? "";
}

/**
 * The element whose hint covers `node`. A data-tip (or a title, once taken)
 * on the node or anything round it wins, and `data-tip=""` means no hint.
 * With neither, the nearest icon control's name is used.
 */
function tipTarget(node: EventTarget | null, adopt = true): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const marked = node.closest<HTMLElement>(adopt ? "[data-tip], [title]" : "[data-tip]");
  if (marked) {
    // A frame's title is its name for screen readers, not a hint.
    if (marked instanceof HTMLIFrameElement) return null;
    if (marked.hasAttribute("title")) adoptTitle(marked);
    return tipText(marked) ? marked : null;
  }
  const control = node.closest<HTMLElement>(ICON_CONTROL);
  return control && tipText(control) ? control : null;
}

/** Starts the tooltip. Returns a function that stops it. */
export function installTooltipHost(win: Window = window): () => void {
  const doc = win.document;
  let chip: HTMLDivElement | null = null;
  let current: HTMLElement | null = null;
  let pressed: HTMLElement | null = null;
  let timer: number | null = null;
  let warmUntil = 0;
  let pointerHeld = false;

  const clearTimer = () => {
    if (timer !== null) {
      win.clearTimeout(timer);
      timer = null;
    }
  };

  const hide = () => {
    clearTimer();
    if (chip?.isConnected && chip.dataset.open === "true") {
      warmUntil = Date.now() + TOOLTIP_WARM_MS;
    }
    if (chip) {
      chip.dataset.open = "false";
      chip.style.visibility = "hidden";
      lower(chip);
    }
    current = null;
  };

  // A modal <dialog> sits in the browser's top layer, over any z-index. The
  // chip joins that layer as a popover, re-entered on each show so it lands
  // above a dialog that opened since. Old browsers keep the plain chip.
  const raise = (el: HTMLDivElement) => {
    if (typeof el.showPopover !== "function") return;
    try {
      if (el.matches(":popover-open")) el.hidePopover();
      el.showPopover();
    } catch {
      // Not connected, or the page is going away: the plain chip still shows.
    }
  };
  const lower = (el: HTMLDivElement) => {
    if (typeof el.hidePopover !== "function") return;
    try {
      if (el.matches(":popover-open")) el.hidePopover();
    } catch {
      // Nothing to lower.
    }
  };

  const show = (target: HTMLElement) => {
    const text = tipText(target);
    if (!text || !target.isConnected) return;
    // A menu button's menu is open under it: the chip would sit on the menu.
    // A row's More button opens one shared menu and has no aria-expanded.
    if (target.getAttribute("aria-haspopup")
      && (target.getAttribute("aria-expanded") === "true" || doc.querySelector('[role="menu"]'))) return;
    if (!chip) {
      chip = doc.createElement("div");
      // viewer-editorial carries the grey palette for anything on <body>.
      chip.className = "viewer-editorial app-tooltip";
      chip.setAttribute("aria-hidden", "true");
      if (typeof chip.showPopover === "function") chip.setAttribute("popover", "manual");
    }
    if (!chip.isConnected) doc.body.appendChild(chip);
    chip.textContent = text;
    chip.style.visibility = "hidden";
    chip.style.left = "0px";
    chip.style.top = "0px";
    raise(chip);
    const rect = target.getBoundingClientRect();
    const viewport = { width: win.innerWidth, height: win.innerHeight };
    const asked = target.getAttribute("data-tip-side") ?? "";
    const side = SIDES.has(asked) ? (asked as TooltipSide) : pickTooltipSide(rect, viewport);
    const size = chip.getBoundingClientRect();
    const at = placeTooltip(rect, { width: size.width, height: size.height }, viewport, side);
    chip.style.left = `${at.left}px`;
    chip.style.top = `${at.top}px`;
    chip.style.visibility = "visible";
    chip.dataset.open = "true";
  };

  const schedule = (target: HTMLElement, atOnce: boolean) => {
    clearTimer();
    current = target;
    if (atOnce || Date.now() < warmUntil) {
      show(target);
      return;
    }
    timer = win.setTimeout(() => {
      timer = null;
      if (current === target) show(target);
    }, TOOLTIP_DELAY_MS);
  };

  // A device where nothing can hover is a touch device: its chips would only
  // ever come from stray mouse-type events, and a chip that comes that way
  // has no hover to leave, so it stays over the page (#924: the Home tab's
  // chip sat over the Documents link at 360 and 390 wide).
  const noHover = () => {
    try {
      return win.matchMedia?.("(any-hover: none)").matches === true;
    } catch {
      return false;
    }
  };

  const onPointerOver = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || noHover()) return;
    const target = tipTarget(event.target);
    if (target === current) return;
    if (!target) {
      if (current) hide();
      return;
    }
    if (pointerHeld || target === pressed) return;
    if (current) hide();
    schedule(target, false);
  };

  const onPointerOut = (event: PointerEvent) => {
    const from = tipTarget(event.target, false);
    const to = tipTarget(event.relatedTarget, false);
    if (from && from === pressed && to !== from) pressed = null;
    if (current && from === current && to !== current) hide();
  };

  // A finger, and the phone's own keyboard: its return key counts as a key,
  // so focus handed back to a button after typing raised a chip nobody could
  // point away. As in Survey (utils/quietFocus.js), only Tab raises one then.
  let lastPointer = "";
  let lastKey = "";
  const isTouchFocus = () => lastPointer === "touch" && lastKey !== "Tab";

  const onPointerDown = (event: PointerEvent) => {
    lastPointer = event.pointerType;
    lastKey = "";
    pointerHeld = true;
    pressed = tipTarget(event.target);
    hide();
  };

  const onPointerUp = () => {
    pointerHeld = false;
  };

  const onFocusIn = (event: FocusEvent) => {
    // Only a keyboard move raises a chip; a click's focus does not.
    if (doc.documentElement.getAttribute("data-focus-ring") !== "keyboard" || isTouchFocus()) return;
    const target = tipTarget(event.target);
    if (target) schedule(target, true);
  };

  const onFocusOut = () => {
    if (current) hide();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    lastKey = event.key;
    if (event.key === "Escape" && current) hide();
  };

  const onScroll = () => {
    if (current) hide();
  };

  // React writes `title` again when a control's hint changes ("Mute" to
  // "Unmute"). Take the new one at once, and refresh the chip if it is up.
  const observer =
    typeof MutationObserver === "function"
      ? new MutationObserver((records) => {
          for (const record of records) {
            const element = record.target;
            if (!(element instanceof Element)) continue;
            if (!element.hasAttribute("title") || !element.hasAttribute("data-tip")) continue;
            adoptTitle(element);
            if (element === current && chip?.dataset.open === "true") show(element as HTMLElement);
          }
        })
      : null;
  observer?.observe(doc.documentElement, { attributes: true, attributeFilter: ["title"], subtree: true });

  const capture = { capture: true, passive: true } as const;
  doc.addEventListener("pointerover", onPointerOver, capture);
  doc.addEventListener("pointerout", onPointerOut, capture);
  doc.addEventListener("pointerdown", onPointerDown, capture);
  doc.addEventListener("pointerup", onPointerUp, capture);
  doc.addEventListener("pointercancel", onPointerUp, capture);
  doc.addEventListener("focusin", onFocusIn, capture);
  doc.addEventListener("focusout", onFocusOut, capture);
  doc.addEventListener("keydown", onKeyDown, capture);
  doc.addEventListener("scroll", onScroll, capture);
  win.addEventListener("blur", onScroll);

  return () => {
    clearTimer();
    observer?.disconnect();
    doc.removeEventListener("pointerover", onPointerOver, capture);
    doc.removeEventListener("pointerout", onPointerOut, capture);
    doc.removeEventListener("pointerdown", onPointerDown, capture);
    doc.removeEventListener("pointerup", onPointerUp, capture);
    doc.removeEventListener("pointercancel", onPointerUp, capture);
    doc.removeEventListener("focusin", onFocusIn, capture);
    doc.removeEventListener("focusout", onFocusOut, capture);
    doc.removeEventListener("keydown", onKeyDown, capture);
    doc.removeEventListener("scroll", onScroll, capture);
    win.removeEventListener("blur", onScroll);
    chip?.remove();
    chip = null;
    current = null;
  };
}
