/** A document's lock (KAL-1001), as Survey's (KAL-49): read-only for everyone
 * until its owner unlocks it. Null when it is open for editing. */
export type WalkthroughLock = {
  lockedAt: string;
  /** Who locked it; only the owner can. */
  lockedBy: string | null;
  label: string | null;
};

/** What the app and the database say when someone changes a locked document. */
export const WALKTHROUGH_LOCKED = "This document is locked.";
export const LOCK_OWNER_ONLY = "Only the document owner can lock or unlock this document.";
export const LOCKED_NO_RENAME = "This document is locked. Unlock it to rename it.";
export const LOCKED_NO_MOVE = "This document is locked. Unlock it to move it.";
export const LOCKED_NO_DELETE = "This document is locked. Unlock it to delete it.";

/** Why these can't be moved or deleted: one of them is locked. Null when none is. */
export function lockedReason(docs: readonly { lock?: unknown }[], verb: "move" | "delete"): string | null {
  if (!docs.some((doc) => doc.lock)) return null;
  if (docs.length > 1) return `Some of these are locked. Unlock them to ${verb} them.`;
  return verb === "move" ? LOCKED_NO_MOVE : LOCKED_NO_DELETE;
}

/** Someone invited as a viewer, in the words the open document's own badge uses. */
export const VIEW_ONLY = "View only. Ask the owner if you need to edit.";

/** Why these can't be renamed, duplicated or moved: this person may only look
 * at one of them. Null when they may change them all, or it can't be told. */
export function viewOnlyReason(docs: readonly { can_edit?: boolean }[]): string | null {
  if (!docs.some((doc) => doc.can_edit === false)) return null;
  return docs.length > 1 ? "Some of these are view only. Ask their owner if you need to edit them." : VIEW_ONLY;
}

/** Why Invite is off for these: only a document's owner, or
 * an admin of the company it belongs to, changes who can see it. That is the
 * right that also deletes it. Null when they may, or it can't be told. */
export function shareReason(docs: readonly { can_delete?: boolean }[]): string | null {
  if (!docs.some((doc) => doc.can_delete === false)) return null;
  return `Only the owner or a company admin can share ${docs.length > 1 ? "some of these" : "this"}.`;
}

/** The database refused because the document is locked. */
export function isLockedError(error: unknown): boolean {
  return Boolean(error) && typeof error === "object" && "message" in error! &&
    typeof error.message === "string" && error.message.includes(WALKTHROUGH_LOCKED);
}

/** A lock from a database row, or null when it has none. */
export function lockFromRow(row: unknown): WalkthroughLock | null {
  if (!row || typeof row !== "object") return null;
  const { locked_at: at, locked_by: by, locked_label: label } = row as Record<string, unknown>;
  if (typeof at !== "string" || !at) return null;
  return {
    lockedAt: at,
    lockedBy: typeof by === "string" ? by : null,
    label: typeof label === "string" && label ? label : null,
  };
}
