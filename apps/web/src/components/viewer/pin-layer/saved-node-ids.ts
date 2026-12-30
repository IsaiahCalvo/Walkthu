/**
 * A placed Node has a stand-in id until its save lands. What was started
 * under the stand-in (a Tag being typed, a note waiting to save, an undo
 * step) finds the saved Node here. Kept apart so the outbox can read it.
 */
const savedIds = new Map<string, string>();
const givenTitles = new Map<string, string>();
const standIns = new Map<string, string>();

/** `title` is the name the server gave the Node when it saved it. */
export function noteSavedNode(tempId: string, nodeId: string, title?: string) {
  savedIds.set(tempId, nodeId);
  if (!standIns.has(nodeId)) standIns.set(nodeId, tempId);
  if (title !== undefined) givenTitles.set(nodeId, title);
}

/** The id the server knows a Node by, or its stand-in id while it has none. */
export function savedNodeId(nodeId: string): string {
  return savedIds.get(nodeId) ?? nodeId;
}

/**
 * The Tag an edit started from, once its Node was saved meanwhile: the name
 * the server gave it, which can differ from the one shown while it waited.
 */
export function titleGivenOnSave(startedAs: string, nodeId: string): string | null {
  if (startedAs === nodeId || savedNodeId(startedAs) !== nodeId) return null;
  return givenTitles.get(nodeId) ?? null;
}

/**
 * One key for a Node's circle before and after its save lands. A new key would
 * put a new circle on the page, and a drag under way would let go of it.
 */
export function nodeDrawKey(nodeId: string): string {
  return standIns.get(nodeId) ?? nodeId;
}

const beingTyped = new Map<symbol, string>();

/** Marks a Tag as being typed until the returned call; nothing else sends it meanwhile. */
export function holdTitle(nodeId: string): () => void {
  const hold = Symbol(nodeId);
  beingTyped.set(hold, nodeId);
  return () => {
    beingTyped.delete(hold);
  };
}

export function isTitleBeingTyped(nodeId: string): boolean {
  for (const id of beingTyped.values()) if (savedNodeId(id) === nodeId) return true;
  return false;
}
