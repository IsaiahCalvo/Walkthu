"use client";

import { useSyncExternalStore } from "react";
import { isWebFeatureOn } from "@/lib/release-channel";

// Page view (Nightly, flag "page-spreads"), as in Survey: Single (one
// column), Double (pages side by side in pairs, 1-2, 3-4 ...) and Cover
// (page 1 alone on the right, then 2-3, 4-5 ..., like an open book). The
// viewer still scrolls down. One setting for the app, kept on this device.
// A phone always shows Single, as Survey does.

export type PageSpread = "single" | "double" | "cover";

export const PAGE_SPREADS: ReadonlyArray<{ id: PageSpread; label: string }> = [
  { id: "single", label: "Single" },
  { id: "double", label: "Double" },
  { id: "cover", label: "Cover" },
];

const STORAGE_KEY = "walkthrough.pageSpread";
const PHONE_QUERY = "(max-width: 767px)";

export function normalizePageSpread(value: unknown): PageSpread {
  return value === "double" || value === "cover" ? value : "single";
}

let current: PageSpread | null = null;
const listeners = new Set<() => void>();

function readSaved(): PageSpread {
  try {
    return normalizePageSpread(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return "single";
  }
}

/** The saved choice (Single when the flag is off). */
export function getPageSpread(): PageSpread {
  if (typeof window === "undefined" || !isWebFeatureOn("page-spreads")) return "single";
  if (current === null) current = readSaved();
  return current;
}

export function setPageSpread(next: PageSpread) {
  current = normalizePageSpread(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, current);
  } catch {
    // Blocked storage: the view still changes until the page reloads.
  }
  for (const listener of listeners) listener();
}

function isPhone(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(PHONE_QUERY).matches
    : false;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const media =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(PHONE_QUERY)
      : null;
  media?.addEventListener?.("change", listener);
  return () => {
    listeners.delete(listener);
    media?.removeEventListener?.("change", listener);
  };
}

/** The saved choice, for the picker. */
export function usePageSpreadSetting(): PageSpread {
  return useSyncExternalStore(subscribe, getPageSpread, () => "single");
}

/** What the canvas lays out now: the saved choice, or Single on a phone. */
export function usePageSpread(): PageSpread {
  return useSyncExternalStore(
    subscribe,
    () => (isPhone() ? "single" : getPageSpread()),
    () => "single",
  );
}

/** Tests only. */
export function resetPageSpread() {
  current = null;
}
