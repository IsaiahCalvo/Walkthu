// The phone's left rail (Survey src/mobile/mobilePdfViewer.css,
// .mobile-pdf-tools): always on screen, the panel tabs at the top and Share
// above More at its foot (SUITE-RULES, "Where things sit"). Survey's numbers
// (board 1): a 36px rail, 28px chips 5px apart (a 33px pitch), 17px glyphs.
// The chip is what you see; its ::after pad fills the whole 36 by 33 slot,
// so the target a finger hits is the slot, as Survey's and Drawboard's.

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

/** A rail menu opens beside its button, bottom edges lined up (Survey: "both
 * take their bottom edge from the button in code"). */
export function railMenuBottom(button: Element | null): number | null {
  if (!button || typeof window === "undefined") return null;
  const rect = button.getBoundingClientRect();
  if (!(rect.height > 0)) return null;
  return Math.max(8, Math.round(window.innerHeight - rect.bottom));
}

/**
 * How tall a rail menu may be: from its bottom edge up to 8px under the top
 * bar, where the rail starts. A longer menu scrolls; without this its first
 * rows sat under the top bar, out of reach.
 */
export function railMenuMaxHeight(button: Element | null): number | null {
  const bottom = railMenuBottom(button);
  const rail = button?.closest('[data-testid="floor-rail-strip"]');
  if (bottom === null || !rail) return null;
  // On a 320px phone the top bar takes two rows and hangs over the rail's top.
  const bar = document.querySelector('[data-testid="viewer-toolbar"]')?.getBoundingClientRect().bottom ?? 0;
  const top = Math.max(rail.getBoundingClientRect().top, bar);
  return Math.max(120, Math.round(window.innerHeight - bottom - top - 8));
}

/** Left edge of a rail menu: 3px past the rail, clear of the notch, as
 * Survey's (`left: calc(var(--mobile-rail-w) + 3px)`). */
export const RAIL_MENU_LEFT = `calc(env(safe-area-inset-left, 0px) + ${PHONE_RAIL_WIDTH + 3}px)`;
