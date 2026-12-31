"use client";

import { useSyncExternalStore } from "react";

/**
 * The open documents this person can't rename: someone else's they may only
 * look at, or a locked one. The open document says so once it has loaded, and
 * its tab reads it, so the tab never offers a rename that fails (as Survey's
 * canRenameTab). A tab that has not loaded yet is left out.
 */
let ids: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

export function setWalkRenameOff(walkthroughId: string, off: boolean) {
  if (ids.has(walkthroughId) === off) return;
  const next = new Set(ids);
  if (off) next.add(walkthroughId);
  else next.delete(walkthroughId);
  ids = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const read = () => ids;

export const useWalksNotMine = () => useSyncExternalStore(subscribe, read, read);
