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

/** The panel asks the walkthrough's stroke layer to save its typed change. */
export const PROPERTIES_APPLY_EVENT = "walkthrough:properties-apply";

export type PropertiesApplyDetail = {
  walkthroughId: string;
  changes: Array<{ annotationId: string; stroke: unknown }>;
};

export function requestPropertiesApply(detail: PropertiesApplyDetail) {
  window.dispatchEvent(new CustomEvent<PropertiesApplyDetail>(PROPERTIES_APPLY_EVENT, { detail }));
}
