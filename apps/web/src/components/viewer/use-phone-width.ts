import { useSyncExternalStore } from "react";

/**
 * Phone-width screens (under Tailwind's `sm`). There the side panels cover
 * the drawing instead of pushing it: a 272-380 px panel on a 390 px screen
 * left the sheet a sliver, or less than nothing.
 */
export const PHONE_WIDTH_QUERY = "(max-width: 639px)";

function phoneQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  return window.matchMedia(PHONE_WIDTH_QUERY);
}

export function isPhoneWidth(): boolean {
  return phoneQuery()?.matches ?? false;
}

function subscribe(onChange: () => void): () => void {
  const query = phoneQuery();
  if (!query || typeof query.addEventListener !== "function") return () => {};
  query.addEventListener("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

export function usePhoneWidth(): boolean {
  return useSyncExternalStore(subscribe, isPhoneWidth, () => false);
}
