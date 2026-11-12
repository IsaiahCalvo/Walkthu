// Pure-fn module — no React, no DOM. Asserted by pin-layer.test.ts.

export type ContentAudit = {
  mediaCount: number;     // photo + video count
  audioCount: number;     // kind === "audio" media_assets count
  hasNotes: boolean;      // !isNotesEmpty(node.notes.text)
};

/** D-15: pin has any associated content if media OR audio OR non-empty notes exist. */
export function hasAnyContent(audit: ContentAudit): boolean {
  return audit.mediaCount > 0 || audit.audioCount > 0 || audit.hasNotes;
}

/** Placeholder ids for nodes the server has not saved yet (see pin-overlay). */
export const UNSAVED_NODE_ID_PREFIX = "optimistic-";

export function isUnsavedNodeId(nodeId: string): boolean {
  return nodeId.startsWith(UNSAVED_NODE_ID_PREFIX);
}

export function advanceDeleteQueue(queue: readonly string[], handledNodeId: string) {
  const remaining = queue.filter((id) => id !== handledNodeId);
  return {
    remaining,
    nextPinId: remaining[0] ?? null,
  };
}

/**
 * TipTap JSON empty-doc detection. Returns true for:
 *   - null / empty string
 *   - `{"type":"doc","content":[]}` (no paragraphs)
 *   - `{"type":"doc","content":[{"type":"paragraph"}]}` (single empty paragraph)
 *   - `{"type":"doc","content":[{"type":"paragraph","content":[]}]}` (empty paragraph wrapping empty content)
 *
 * Returns false if any text node with non-whitespace content exists anywhere in the tree.
 */
export function isNotesEmpty(text: string | null | undefined): boolean {
  if (!text) return true;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // unparseable: treat as having content (safe default — confirm dialog)
    return false;
  }
  if (!parsed || typeof parsed !== "object") return true;
  const root = parsed as { type?: string; content?: unknown[] };
  if (root.type !== "doc" || !Array.isArray(root.content)) return true;
  return !hasNonEmptyText(root.content);
}

function hasNonEmptyText(nodes: unknown[]): boolean {
  for (const n of nodes) {
    if (!n || typeof n !== "object") continue;
    const node = n as { type?: string; text?: unknown; content?: unknown[] };
    if (node.type === "text" && typeof node.text === "string" && node.text.trim().length > 0)
      return true;
    if (Array.isArray(node.content) && hasNonEmptyText(node.content)) return true;
  }
  return false;
}
