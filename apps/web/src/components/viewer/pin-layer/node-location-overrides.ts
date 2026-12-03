/**
 * The Location this device last saved for a Node, until the Node list it was
 * opened from catches up (#641). The card reads its first value from that
 * list, which isn't refreshed after a Location save, so reopening the Node
 * would show the old text. The override is used only while the list still
 * shows the value it was saved over; once the list moves on (a reload, or
 * someone else's change), the list wins.
 */
const overrides = new Map<string, { base: string; saved: string }>();

function key(walkthroughId: string, nodeId: string) {
  return `${walkthroughId}:${nodeId}`;
}

export function rememberSavedLocation(
  walkthroughId: string,
  nodeId: string,
  base: string,
  saved: string,
) {
  overrides.set(key(walkthroughId, nodeId), { base, saved });
}

export function currentLocation(
  walkthroughId: string,
  nodeId: string,
  fromList: string,
): string {
  const k = key(walkthroughId, nodeId);
  const entry = overrides.get(k);
  if (!entry) return fromList;
  if (entry.base === fromList) return entry.saved;
  overrides.delete(k);
  return fromList;
}
