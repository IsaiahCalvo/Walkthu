"use client";

import { useSyncExternalStore } from "react";

// Open or closed, shared by the mark menu (opens it) and the panel. Defaults
// to open so selecting a mark automatically shows the right-hand inspector,
// matching Survey (#441); PropertiesPanel still renders nothing with no mark
// picked and stays closed once dismissed until reopened. Not saved.

let open = true;
const listeners = new Set<() => void>();

export function isPropertiesPanelOpen(): boolean {
  return open;
}

export function setPropertiesPanelOpen(next: boolean) {
  if (open === next) return;
  open = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The panel shows from 768px up (md), as Survey's, which has no panel on a
 * phone. Below that, the quick bar and the mark menu leave Properties out,
 * so no button does nothing (#650).
 */
export function propertiesPanelFits(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return !window.matchMedia("(max-width: 767px)").matches;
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
