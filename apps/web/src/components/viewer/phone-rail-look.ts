// The phone's left rail (Survey src/mobile/mobilePdfViewer.css,
// .mobile-pdf-tools): always on screen, the panel tabs at the top and Share
// above More at its foot (SUITE-RULES, "Where things sit"). Walkthru's rail
// is 44px, the size of a finger's target, so every button is a full 44px
// target with no hit pads reaching past the rail. Survey draws a 36px rail
// with 28px chips and 44px pads; the look is the same, the pads are the rail.

export const PHONE_RAIL_WIDTH = 44;

/** A 44px rail button: no plate at rest, the shared hover and press fills,
 * the focus ring on keyboard focus only. An open menu's button turns to the
 * full ink with no plate, as Survey's (mobilePdfViewer.css). */
export const PHONE_RAIL_BUTTON =
  "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)] active:bg-[var(--state-pressed)] active:duration-0 aria-expanded:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus)] disabled:cursor-not-allowed disabled:text-[var(--text-off)]";

/** A rail menu opens beside its button, bottom edges lined up (Survey: "both
 * take their bottom edge from the button in code"). */
export function railMenuBottom(button: Element | null): number | null {
  if (!button || typeof window === "undefined") return null;
  const rect = button.getBoundingClientRect();
  if (!(rect.height > 0)) return null;
  return Math.max(8, Math.round(window.innerHeight - rect.bottom));
}

/** Left edge of a rail menu: just past the rail, clear of the notch. */
export const RAIL_MENU_LEFT = `calc(env(safe-area-inset-left, 0px) + ${PHONE_RAIL_WIDTH + 6}px)`;
