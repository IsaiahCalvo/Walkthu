"use client";

import { useSyncExternalStore } from "react";
import type { SheetPageActions } from "./floor-rail-sheets-panel";

/**
 * The Sheets panel's page actions, shared with the page itself so a
 * right-click on a sheet offers the same page commands (Survey's page menu).
 * The rail owns them; the canvas only reads.
 */
const actionsByWalkthrough = new Map<string, SheetPageActions>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function publishCanvasPageActions(
  walkthroughId: string,
  actions: SheetPageActions | undefined,
) {
  if (actions) actionsByWalkthrough.set(walkthroughId, actions);
  else actionsByWalkthrough.delete(walkthroughId);
  notify();
  return () => {
    if (actionsByWalkthrough.get(walkthroughId) !== actions) return;
    actionsByWalkthrough.delete(walkthroughId);
    notify();
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCanvasPageActions(walkthroughId: string) {
  return useSyncExternalStore(
    subscribe,
    () => actionsByWalkthrough.get(walkthroughId),
    () => undefined,
  );
}
