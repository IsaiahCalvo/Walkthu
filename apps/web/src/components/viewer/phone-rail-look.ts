// The phone's left rail (Survey src/mobile/mobilePdfViewer.css,
// .mobile-pdf-tools): always on screen, the panel tabs at the top and Share
// above More at its foot (SUITE-RULES, "Where things sit"). Survey's numbers
// (board 1): a 36px rail, 28px chips 5px apart (a 33px pitch), 17px glyphs.
// The chip is what you see; its ::after pad fills the whole 36 by 33 slot,
// so the target a finger hits is the slot, as Survey's and Drawboard's.

import { useLayoutEffect, type RefObject } from "react";

export const PHONE_RAIL_WIDTH = 36;

/** Survey's chip and the gap between two chips (a 33px pitch). */
export const PHONE_RAIL_CHIP = 28;
export const PHONE_RAIL_GAP = 5;

/** A 28px rail chip with a pad over its whole slot: no plate at rest, the
 * shared hover and press fills, the focus ring on keyboard focus only. An
 * open menu's button turns to the full ink with no plate, as Survey's
 * (mobilePdfViewer.css). Its glyph is 17px (phone-rail.css). */
export const PHONE_RAIL_BUTTON =
  "phone-rail-chip relative flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-secondary)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)] active:bg-[var(--state-pressed)] active:duration-0 aria-expanded:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus)] disabled:cursor-not-allowed disabled:text-[var(--text-off)]";

/**
 * Where a rail menu stands (Survey's `--rail-menu-top` and `--rail-menu-bottom`,
 * MobilePdfViewerChrome.jsx): bottom edges lined up with its button while it
 * fits above it. A longer menu grows down past the button, as far as the bar at
 * the foot, before it scrolls: on a small phone it stopped at the button and
 * hid half its rows with room free below. Its top stays 8px under the top bar.
 */
export function railMenuPlace(button: Element | null, menuHeight: number): { bottom: number; maxHeight: number } | null {
  if (!button || typeof window === "undefined") return null;
  const rect = button.getBoundingClientRect();
  if (!(rect.height > 0)) return null;
  const rail = button.closest('[data-testid="floor-rail-strip"]')?.getBoundingClientRect();
  // On a 320px phone the top bar takes two rows and hangs over the rail's top.
  const bar = document.querySelector('[data-testid="viewer-toolbar"]')?.getBoundingClientRect().bottom ?? 0;
  const top = Math.max(rail?.top ?? 0, bar) + 8;
  const dock = document.querySelector(".mobile-pdf-dock")?.getBoundingClientRect();
  const floor = (dock && dock.height > 0 ? dock.top : window.innerHeight) - 8;
  const foot = Math.min(floor, Math.max(rect.bottom, top + menuHeight));
  return { bottom: Math.round(window.innerHeight - foot), maxHeight: Math.max(120, Math.round(foot - top)) };
}

/** Keeps an open rail menu in its place while its rows change or the phone
 * turns. It writes the two styles itself, before the menu is painted. */
export function useRailMenuPlace(on: boolean, menuRef: RefObject<HTMLElement | null>, buttonRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!on || !menu) return undefined;
    const place = () => {
      const spot = railMenuPlace(buttonRef.current, menu.scrollHeight + menu.offsetHeight - menu.clientHeight);
      menu.style.bottom = `${spot?.bottom ?? 8}px`;
      menu.style.maxHeight = spot ? `${spot.maxHeight}px` : "";
    };
    place();
    const rows = typeof MutationObserver === "function" ? new MutationObserver(place) : null;
    rows?.observe(menu, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", place);
    return () => {
      rows?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [on, menuRef, buttonRef]);
}

/** Left edge of a rail menu: 3px past the rail, clear of the notch, as
 * Survey's (`left: calc(var(--mobile-rail-w) + 3px)`). */
export const RAIL_MENU_LEFT = `calc(env(safe-area-inset-left, 0px) + ${PHONE_RAIL_WIDTH + 3}px)`;
