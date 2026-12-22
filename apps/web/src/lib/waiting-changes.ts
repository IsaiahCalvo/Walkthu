/**
 * Told whenever a change is kept on this device, or has reached the server,
 * so the save status never says "Up to date" over one that waits (#1002).
 */
const EVENT = "walkthru:waiting-changes";

export function announceWaitingChange() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export function subscribeWaitingChanges(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
