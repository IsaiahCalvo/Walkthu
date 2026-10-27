import { isNotesDocumentEmpty } from "@walkthrough/shared";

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

export function advanceDeleteQueue(queue: readonly string[], handledNodeId: string) {
  const remaining = queue.filter((id) => id !== handledNodeId);
  return {
    remaining,
    nextPinId: remaining[0] ?? null,
  };
}

/** Unknown/canvas/media documents remain content even when their text is empty. */
export function isNotesEmpty(text: string | null | undefined): boolean {
  return isNotesDocumentEmpty(text);
}
