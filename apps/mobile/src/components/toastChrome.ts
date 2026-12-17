// Where the app's chrome leaves room for the toast stack (Survey's
// ToastHost PHONE_TOP_CHROME_SELECTORS and styles.css "PHONE TOASTS"): on a
// phone the stack hangs under the lowest top bar on screen, the tool strip
// under the viewer header included, so a toast never covers the strip's own
// controls; in the viewer it starts right of the tool rail. A screen that has
// such chrome says so here; with none, each host keeps its own placement.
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
