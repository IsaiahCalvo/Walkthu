"use client";

import { useSyncExternalStore } from "react";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";

// Desktop shows the inspector on selection. The phone sheet opens on request
// so tapping a mark never covers the canvas by itself. Phone is the suite's
// one rule (lib/phone-layout.ts), not the window width.
const PHONE_QUERY = PHONE_LAYOUT_MEDIA;
let desktopOpen = true;
let phoneOpen = false;
const listeners = new Set<() => void>();

function mediaQuery(query: string) {
  return typeof window === "undefined" || typeof window.matchMedia !== "function"
    ? null
    : window.matchMedia(query);
}

export function propertiesPanelFits(): boolean {
  return !mediaQuery(PHONE_QUERY)?.matches;
}

export function isPropertiesPanelOpen(): boolean {
  return propertiesPanelFits() ? desktopOpen : phoneOpen;
}

export function setPropertiesPanelOpen(next: boolean) {
  if (isPropertiesPanelOpen() === next) return;
  if (propertiesPanelFits()) desktopOpen = next;
  else phoneOpen = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const query = mediaQuery(PHONE_QUERY);
  query?.addEventListener?.("change", listener);
  return () => {
    listeners.delete(listener);
    query?.removeEventListener?.("change", listener);
  };
}

export function usePropertiesPanelOpen(): boolean {
  return useSyncExternalStore(subscribe, isPropertiesPanelOpen, () => false);
}

/**
 * Pinned to the side panel (Survey's "Pin to side panel"): the panel docks as
 * a full-height column beside the right rail, the drawing glides aside for
 * it, and it stays there with nothing picked. Kept on this device.
 */
const PINNED_KEY = "walkthru.propertiesPanelPinned";
let pinned: boolean | null = null;

export function isPropertiesPanelPinned(): boolean {
  if (pinned === null) {
    try {
      pinned = typeof window !== "undefined" && window.localStorage?.getItem(PINNED_KEY) === "1";
    } catch {
      pinned = false;
    }
  }
  return pinned;
}

export function setPropertiesPanelPinned(next: boolean) {
  if (isPropertiesPanelPinned() === next) return;
  pinned = next;
  try {
    window.localStorage?.setItem(PINNED_KEY, next ? "1" : "0");
  } catch {
    // A private window may refuse; the choice holds for this visit.
  }
  // A pin opens it; an unpin leaves it open as the floating card.
  if (next && propertiesPanelFits()) desktopOpen = true;
  for (const listener of listeners) listener();
}

export function usePropertiesPanelPinned(): boolean {
  return useSyncExternalStore(subscribe, isPropertiesPanelPinned, () => false);
}

/** For tests. */
export function resetPropertiesPanelForTests() {
  desktopOpen = true;
  phoneOpen = false;
  pinned = null;
}

/** The panel asks the walkthrough's stroke layer to save its typed change. */
export const PROPERTIES_APPLY_EVENT = "walkthrough:properties-apply";

export type PropertiesApplyDetail = {
  walkthroughId: string;
  /**
   * `paintOnly`: take only the look (colour, width, fill, ends, words' size
   * and format) from `stroke` onto the mark as the page has it now
   * (mergeMarkPaint), for a change built from an older read of the mark.
   */
  changes: Array<{ annotationId: string; stroke: unknown; paintOnly?: boolean }>;
};

export function requestPropertiesApply(detail: PropertiesApplyDetail) {
  window.dispatchEvent(new CustomEvent<PropertiesApplyDetail>(PROPERTIES_APPLY_EVENT, { detail }));
}
