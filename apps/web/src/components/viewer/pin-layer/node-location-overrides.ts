import { getPendingNodeChange } from "./node-change-outbox";
import { savedNodeId } from "./saved-node-ids";

/**
 * The Location this device last saved for a Node, until the Node list it was
 * opened from catches up (#641). The card reads its first value from that
 * list, which isn't refreshed after a Location save, so reopening the Node
 * would show the old text. The override is used only while the list still
 * shows the value it was saved over; once the list moves on (a reload, or
 * someone else's change), the list wins.
 */
const overrides = new Map<string, { base: string; saved: string }>();
const listeners = new Set<() => void>();

/** Tells every open card and panel of a Node when its Location changes. */
export function subscribeLocations(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function key(walkthroughId: string, nodeId: string) {
  return `${walkthroughId}:${savedNodeId(nodeId)}`;
}

export function rememberSavedLocation(
  walkthroughId: string,
  nodeId: string,
  base: string,
  saved: string,
) {
  overrides.set(key(walkthroughId, nodeId), { base, saved });
  for (const listener of listeners) listener();
}

/** A Node placed on this device got its saved id: its Location follows it. */
export function renameSavedLocation(walkthroughId: string, fromId: string, toId: string) {
  const entry = overrides.get(`${walkthroughId}:${fromId}`);
  if (!entry) return;
  overrides.delete(`${walkthroughId}:${fromId}`);
  overrides.set(`${walkthroughId}:${toId}`, entry);
}

export function currentLocation(
  walkthroughId: string,
  nodeId: string,
  fromList: string,
): string {
  // Still waiting on this device, also after a reload.
  const waiting = getPendingNodeChange(walkthroughId, savedNodeId(nodeId))?.fields.location;
  if (typeof waiting === "string") return waiting;
  const k = key(walkthroughId, nodeId);
  const entry = overrides.get(k);
  if (!entry) return fromList;
  if (entry.base === fromList) return entry.saved;
  overrides.delete(k);
  return fromList;
}
