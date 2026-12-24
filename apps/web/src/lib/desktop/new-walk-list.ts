import type { Walkthrough } from "@/components/upload/home/home-types";

// Walks started in the desktop app that the server doesn't have yet. The code
// that keeps and sends them (new-walks.ts) is loaded only there; this is what
// the ordinary pages read, and on the web it stays empty.

/** Sent on window when the server turns a waiting walk down. */
export const NEW_WALK_REFUSED_EVENT = "walkthru:new-walk-refused";
export type NewWalkRefusal = { walkthroughId: string; name: string; reason: string };

const NONE: readonly Walkthrough[] = [];
let rows = NONE;
const listeners = new Set<() => void>();

/** Home's rows for the waiting walks, newest first. The same array until it changes. */
export const listNewWalks = () => rows;
export const noNewWalks = () => NONE;
export const isNewWalk = (walkthroughId: string) => rows.some((row) => row.id === walkthroughId);

export function setNewWalks(next: readonly Walkthrough[]) {
  if (next.length === 0 && rows.length === 0) return;
  rows = next.length === 0 ? NONE : next;
  listeners.forEach((listener) => listener());
}

export function subscribeNewWalks(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Home's list with the waiting walks in it, on top. */
export function withNewWalks(list: Walkthrough[]): Walkthrough[] {
  const have = new Set(list.map(({ id }) => id));
  const missing = rows.filter(({ id }) => !have.has(id));
  return missing.length === 0 ? list : [...missing, ...list];
}
