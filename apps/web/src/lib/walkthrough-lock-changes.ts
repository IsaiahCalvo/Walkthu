"use client";

import { useCallback, useSyncExternalStore } from "react";
import { createTabLine } from "@/lib/other-tabs";
import type { WalkthroughLock } from "@/lib/walkthrough-lock-copy";

/**
 * Locks and unlocks made on this device, so an open document turns read-only
 * (or back) at once, before its data is read again. Each one counts only
 * until the server's own answer moves on from what it replaced.
 */
type Change = { was: string | null; now: WalkthroughLock | null };

const changes = new Map<string, Change>();
const listeners = new Set<() => void>();
let version = 0;

/** Your other tabs: Home may lock a walk that is open beside it (KAL-1048). They ask the server themselves. */
export const lockChangedHere = createTabLine<string>("walkthru:lock-changed");

export function rememberLockChange(walkthroughId: string, was: WalkthroughLock | null | undefined, now: WalkthroughLock | null) {
  changes.set(walkthroughId, { was: was?.lockedAt ?? null, now });
  version += 1;
  for (const listener of listeners) listener();
}

export function lockNow(walkthroughId: string, fromServer: WalkthroughLock | null | undefined): WalkthroughLock | null | undefined {
  const change = changes.get(walkthroughId);
  if (!change || (fromServer?.lockedAt ?? null) !== change.was) return fromServer;
  return change.now;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Changes whenever a lock does; for a list that calls `lockNow` per row. */
export const useLockChanges = () => useSyncExternalStore(subscribe, () => version, () => version);

/** One open document's lock, right now. */
export function useWalkthroughLock(walkthroughId: string, fromServer: WalkthroughLock | null | undefined) {
  const read = useCallback(() => lockNow(walkthroughId, fromServer) ?? null, [walkthroughId, fromServer]);
  return useSyncExternalStore(subscribe, read, read);
}
