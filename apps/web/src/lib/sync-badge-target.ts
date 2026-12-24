"use client";

import { useEffect, useSyncExternalStore } from "react";

// Owner 2026-12-08: the sync status left the rail foot. The dot on your
// picture (at the left rail's foot since KAL-999) carries it, as Survey's does. Only an open
// walk the viewer edits from the account (not a PDF kept on this device, not a
// read-only view) has anything to sync, so the viewer says which walks those are.

const tracked = new Map<string, number>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The viewer: while `shown`, this walk's changes sync to the account. */
export function useSyncBadgeTarget(walkthroughId: string, shown: boolean) {
  useEffect(() => {
    if (!shown) return;
    tracked.set(walkthroughId, (tracked.get(walkthroughId) ?? 0) + 1);
    emit();
    return () => {
      const left = (tracked.get(walkthroughId) ?? 1) - 1;
      if (left > 0) tracked.set(walkthroughId, left);
      else tracked.delete(walkthroughId);
      emit();
    };
  }, [walkthroughId, shown]);
}

/** Your picture: does the open walk sync to the account? */
export function useSyncTracked(walkthroughId: string | null): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (walkthroughId ? tracked.has(walkthroughId) : false),
    () => false,
  );
}
