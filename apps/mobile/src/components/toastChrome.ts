// Where the app's chrome leaves room for the toast stack (Survey's
// ToastHost PHONE_TOP_CHROME_SELECTORS and styles.css "PHONE TOASTS"): on a
// phone the stack hangs under the lowest top bar on screen, the tool strip
// under the viewer header included, so a toast never covers the strip's own
// controls; in the viewer it starts right of the tool rail. A screen that has
// such chrome says so here; with none, each host keeps its own placement.
// Only the screen's own host (the root one in App.tsx) takes it: a Modal on
// top (the camera, the media viewer, the PDF editor) has its own top bar and
// places its own stack. A host told to "keep" (a sheet, a popover, which
// leave the screen's bars in view) keeps where the stack was.
import { useSyncExternalStore } from "react";

/** Points below the safe area (top) and right of it (left) where the stack starts. */
export type ToastChrome = { top: number; left: number } | null;

let chrome: ToastChrome = null;
const listeners = new Set<() => void>();

export function setToastChrome(next: ToastChrome) {
  if (chrome === next || (chrome && next && chrome.top === next.top && chrome.left === next.left)) return;
  chrome = next;
  listeners.forEach((listener) => listener());
}

export function getToastChrome(): ToastChrome {
  return chrome;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useToastChrome(): ToastChrome {
  return useSyncExternalStore(subscribe, getToastChrome, getToastChrome);
}

/** Where a host hangs its stack: points below the safe area (top) and right of it (left). */
export type ToastPlace = { top: number; left: number };

/** The left gutter with no rail beside the stack. */
export const TOAST_GUTTER = 16;

/**
 * Where a host puts its stack. `asked` is the host's own top, or "keep" for
 * where the stack was (`kept`). The screen's chrome counts only for the
 * screen's own host.
 */
export function toastPlace(asked: number | "keep", chrome: ToastChrome, screenHost: boolean, kept: ToastPlace): ToastPlace {
  if (asked === "keep") return kept;
  const own = screenHost ? chrome : null;
  return { top: own?.top ?? asked, left: own?.left ?? TOAST_GUTTER };
}
