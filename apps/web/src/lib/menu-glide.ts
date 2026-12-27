/**
 * Menu hover glide, Survey's MenuGlide (src/components/MenuGlide.jsx and
 * .css): in a menu the hover is ONE strip that glides from row to row, not a
 * fill that flashes on each row in turn. The strip is the raised grey
 * (--surface-3, 4px corners) with a 3x14px ink bar at its left; it glides
 * over --motion-glide on --ease-glide, fades in on the first row, turns the
 * soft red with a red bar on a danger row, and shows the pressed grey while
 * a row is held. The keyboard moves it too.
 *
 * One delegated listener set for every menu (role="menu", and the canvas
 * menu's card), installed once with the tooltip host, so no menu has to opt
 * in. The strip sits behind the rows (z-index -1 inside the menu's own
 * stacking context), and globals.css takes the rows' own hover fill off
 * while a strip is shown (data-menu-glide-ready).
 */

const MENU = '[role="menu"], .canvas-menu';
const ROW =
  '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], .canvas-menu-row';
const DANGER = '.is-danger, [data-danger="true"]';

function rowFrom(target: EventTarget | null): { menu: HTMLElement; row: HTMLElement } | null {
  const el = target instanceof Element ? target : null;
  const row = el?.closest<HTMLElement>(ROW);
  if (!row) return null;
  const menu = row.closest<HTMLElement>(MENU);
  if (!menu || !menu.contains(row)) return null;
  if (row.matches(":disabled, [aria-disabled='true'], [data-plain-states]")) return null;
  // A row inside a nested menu belongs to that menu.
  return { menu, row };
}

/** The row each menu's strip sits on. */
const rowOf = new WeakMap<HTMLElement, HTMLElement>();

/** A menu whose rows change while it is open (a line of news under a row)
 *  takes its strip along, or drops it with the row it sat on. */
function followRows(menu: HTMLElement) {
  const view = menu.ownerDocument.defaultView;
  if (!view?.MutationObserver) return;
  new view.MutationObserver(() => {
    const strip = menu.querySelector<HTMLElement>(":scope > [data-menu-glide]");
    const row = rowOf.get(menu);
    if (!strip?.hasAttribute("data-shown") || !row) return;
    if (menu.contains(row)) moveStrip(strip, menu, row);
    else hide(menu);
  }).observe(menu, { childList: true, subtree: true, characterData: true });
}

function stripOf(menu: HTMLElement): HTMLElement | null {
  const view = menu.ownerDocument.defaultView;
  // The strip is placed against the menu: it needs a positioned box.
  if (view && view.getComputedStyle(menu).position === "static") return null;
  let strip = menu.querySelector<HTMLElement>(":scope > [data-menu-glide]");
  if (!strip) {
    strip = menu.ownerDocument.createElement("span");
    strip.setAttribute("data-menu-glide", "");
    strip.setAttribute("aria-hidden", "true");
    menu.insertBefore(strip, menu.firstChild);
    followRows(menu);
  }
  return strip;
}

/** Places `strip` over `row`, gliding there unless it is just showing. */
export function moveStrip(strip: HTMLElement, menu: HTMLElement, row: HTMLElement) {
  rowOf.set(menu, row);
  const menuBox = menu.getBoundingClientRect();
  const box = row.getBoundingClientRect();
  const top = box.top - menuBox.top + menu.scrollTop - menu.clientTop;
  const left = box.left - menuBox.left + menu.scrollLeft - menu.clientLeft;
  const fresh = !strip.hasAttribute("data-shown");
  if (fresh) strip.style.transition = "none";
  strip.style.width = `${box.width}px`;
  strip.style.height = `${box.height}px`;
  strip.style.transform = `translate(${left}px, ${top}px)`;
  strip.toggleAttribute("data-danger", row.matches(DANGER) || Boolean(row.closest(DANGER)));
  if (fresh) {
    void strip.offsetWidth;
    strip.style.transition = "";
  }
  strip.setAttribute("data-shown", "");
  menu.setAttribute("data-menu-glide-ready", "");
}

function hide(menu: HTMLElement) {
  const strip = menu.querySelector<HTMLElement>(":scope > [data-menu-glide]");
  strip?.removeAttribute("data-shown");
  strip?.removeAttribute("data-pressed");
  menu.removeAttribute("data-menu-glide-ready");
}

type Installed = Document & { __walkthruMenuGlide?: boolean };

export function installMenuGlide(doc: Document | undefined) {
  if (!doc) return;
  const d = doc as Installed;
  if (d.__walkthruMenuGlide) return;
  d.__walkthruMenuGlide = true;
  const onOver = (event: Event) => {
    if ((event as PointerEvent).pointerType === "touch") return;
    // Over the menu's padding or a separator the strip stays put.
    const hit = rowFrom(event.target);
    if (!hit) return;
    const strip = stripOf(hit.menu);
    if (strip) moveStrip(strip, hit.menu, hit.row);
  };
  const onOut = (event: Event) => {
    const from = event.target instanceof Element ? event.target.closest<HTMLElement>(MENU) : null;
    const to = (event as PointerEvent).relatedTarget;
    if (!from || (to instanceof Node && from.contains(to))) return;
    hide(from);
  };
  const onFocus = (event: Event) => {
    const target = event.target as Element | null;
    if (!target?.matches?.(":focus-visible")) return;
    const hit = rowFrom(target);
    if (!hit) return;
    const strip = stripOf(hit.menu);
    if (strip) moveStrip(strip, hit.menu, hit.row);
  };
  const onDown = (event: Event) => {
    const hit = rowFrom(event.target);
    hit?.menu.querySelector(":scope > [data-menu-glide]")?.setAttribute("data-pressed", "");
  };
  const onUp = () => {
    doc.querySelectorAll("[data-menu-glide][data-pressed]").forEach((el) => el.removeAttribute("data-pressed"));
  };
  doc.addEventListener("pointerover", onOver, true);
  doc.addEventListener("pointerout", onOut, true);
  doc.addEventListener("focusin", onFocus, true);
  doc.addEventListener("pointerdown", onDown, true);
  doc.addEventListener("pointerup", onUp, true);
  doc.addEventListener("pointercancel", onUp, true);
}
