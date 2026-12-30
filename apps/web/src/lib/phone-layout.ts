import { useSyncExternalStore } from "react";

/**
 * Phone layout or desktop layout: the one decision, as Survey makes it
 * (Survey src/utils/layoutMode.js, owner 2026-10-13).
 *
 * The layout follows the size of the SCREEN, never the window width: a screen
 * whose short side is under 600 CSS px and whose main pointer is a finger is a
 * phone, upright or turned sideways. The size alone took computers for phones
 * (KAL-1056): Windows at 150% or 200% makes a laptop's screen that small in
 * CSS px, but its main pointer is a mouse. An Android phone with a pen (Galaxy
 * Ultra) owns up to no finger at all, but nothing on it hovers, and a
 * computer's mouse does. One with a Bluetooth mouse is a small touch screen as
 * long as a phone's (9:5 or longer; laptops are 16:9 or squarer). An iPad, a
 * touch laptop and a desktop window dragged narrow keep the desktop layout, so
 * dragging a window never swaps every control.
 *
 * The rule is one media string, so the stylesheets and the code can never
 * disagree: CSS writes PHONE_LAYOUT_MEDIA verbatim in its `@media` rules and
 * the code asks matchMedia the same question. `device-width` and
 * `device-height` are the screen's size in CSS px (iOS keeps them upright,
 * Android swaps them when turned), so either side under 600 is "the short side
 * is under 600" on both. phone-layout.test.ts keeps every viewer stylesheet on
 * this string.
 */

/** The screen's short side must be under this (CSS px) for the phone layout. */
export const PHONE_SCREEN_SHORT_SIDE_LIMIT = 600;

/** The phone layout as a media query (screens only, never print). */
export const PHONE_LAYOUT_MEDIA =
  "screen and (max-device-width: 599px) and (pointer: coarse), screen and (max-device-height: 599px) and (pointer: coarse), screen and (max-device-width: 599px) and (hover: none), screen and (max-device-height: 599px) and (hover: none), screen and (max-device-width: 599px) and (any-pointer: coarse) and (max-device-aspect-ratio: 5/9), screen and (max-device-height: 599px) and (any-pointer: coarse) and (min-device-aspect-ratio: 9/5)";

/** Its exact opposite, for stylesheet rules that are desktop-only. */
export const DESKTOP_LAYOUT_MEDIA =
  "screen and (min-device-width: 600px) and (min-device-height: 600px), screen and (not (pointer: coarse)) and (not (hover: none)) and (not ((any-pointer: coarse) and ((max-device-aspect-ratio: 5/9) or (min-device-aspect-ratio: 9/5))))";

/** Is a screen of this size a phone's? Only for a browser with no matchMedia. */
export function isPhoneScreen(width: unknown, height: unknown): boolean {
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0) || !(h > 0)) return false;
  return Math.min(w, h) < PHONE_SCREEN_SHORT_SIDE_LIMIT;
}

function phoneMedia(win: Window | undefined): MediaQueryList | null {
  if (!win || typeof win.matchMedia !== "function") return null;
  try {
    return win.matchMedia(PHONE_LAYOUT_MEDIA) ?? null;
  } catch {
    return null;
  }
}

function currentWindow(): Window | undefined {
  return typeof window === "undefined" ? undefined : window;
}

/** Should this window show the phone layout? */
export function isPhoneLayout(win: Window | undefined = currentWindow()): boolean {
  if (!win) return false;
  const media = phoneMedia(win);
  if (media) return Boolean(media.matches);
  if (typeof win.matchMedia === "function") return false;
  return isPhoneScreen(win.screen?.width, win.screen?.height);
}

/**
 * Calls onChange whenever the answer may have changed (the window moved to
 * another screen, or a device emulator changed the screen). Returns the
 * unsubscribe function.
 */
export function subscribePhoneLayout(
  onChange: () => void,
  win: Window | undefined = currentWindow(),
): () => void {
  const media = phoneMedia(win);
  if (!media) return () => {};
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }
  // Safari before 14.
  const legacy = media as MediaQueryList & {
    addListener?: (listener: () => void) => void;
    removeListener?: (listener: () => void) => void;
  };
  legacy.addListener?.(onChange);
  return () => legacy.removeListener?.(onChange);
}

const subscribe = (onChange: () => void) => subscribePhoneLayout(onChange);
const snapshot = () => isPhoneLayout();

/** Phone layout or desktop layout, live. The server and first paint are desktop. */
export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

/**
 * A desktop window too narrow to give a side panel its room (a window
 * dragged narrow, iPad Slide Over or Split View). With one 320 px panel open
 * beside the two 48 px strips, the drawing column would be under 360 px, so
 * there the side panels cover the drawing, as on a phone, instead of
 * pushing it to nothing. The layout stays the desktop one: only where the
 * panels sit changes.
 */
export const DRAWING_COLUMN_MIN = 360;
export const NARROW_DESK_MEDIA = `(max-width: ${48 + 48 + 320 + DRAWING_COLUMN_MIN - 1}px)`;

function narrowDeskMedia(win: Window | undefined): MediaQueryList | null {
  if (!win || typeof win.matchMedia !== "function") return null;
  try {
    return win.matchMedia(NARROW_DESK_MEDIA) ?? null;
  } catch {
    return null;
  }
}

/** Do side panels cover the drawing here (a phone, or a narrow desktop window)? */
export function isPanelsOverlay(win: Window | undefined = currentWindow()): boolean {
  if (isPhoneLayout(win)) return true;
  return Boolean(narrowDeskMedia(win)?.matches);
}

function subscribePanelsOverlay(onChange: () => void): () => void {
  const win = currentWindow();
  const stopPhone = subscribePhoneLayout(onChange, win);
  const media = narrowDeskMedia(win);
  if (!media || typeof media.addEventListener !== "function") return stopPhone;
  media.addEventListener("change", onChange);
  return () => {
    stopPhone();
    media.removeEventListener?.("change", onChange);
  };
}

/** Side panels cover the drawing (phone or narrow desktop window), live. */
export function usePanelsOverlay(): boolean {
  return useSyncExternalStore(subscribePanelsOverlay, () => isPanelsOverlay(), () => false);
}
