// Pure-fn module — wraps localStorage. Asserted by pin-layer.test.ts.
// Per D-36: keys are `walkthrough:{wId}:node:{nId}:{field}` and `walkthrough:{wId}:notes`.
// Per D-37: cleared on successful auto-save (caller responsibility).
// Per D-38: survives accidental close, reload, tab close (localStorage semantics).

import { announceLocalRowAdded } from "@/lib/local-rows";

export type FieldKey = "title" | "notes";

/**
 * Generates namespaced localStorage keys for draft persistence.
 * All keys are scoped per-walkthrough so drafts never leak across walkthroughs (D-36).
 */
export const draftKey = {
  /** Key for a per-node field draft (e.g. title or notes). */
  node: (walkthroughId: string, nodeId: string, field: FieldKey): string =>
    `walkthrough:${walkthroughId}:node:${nodeId}:${field}`,
  /** Key for the walkthrough-wide notes drawer draft. */
  drawer: (walkthroughId: string): string =>
    `walkthrough:${walkthroughId}:notes`,
};

/** The Node whose notes a draft key holds, or null for any other key. */
export function nodeOfNotesDraft(walkthroughId: string, key: string): string | null {
  const [start, end] = draftKey.node(walkthroughId, "|", "notes").split("|") as [string, string];
  return key.startsWith(start) && key.endsWith(end) ? key.slice(start.length, -end.length) || null : null;
}

/**
 * Read a draft from localStorage. Returns null in non-browser env (SSR) or on error.
 */
export function readDraft(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Drafts typed since this page loaded, as opposed to left from an earlier visit. */
const writtenThisVisit = new Set<string>();

/**
 * True for a draft left from an earlier visit (a crash, a closed tab): only
 * that one is "restored". A brand-new Node whose Tag was typed a moment ago
 * showed "unsaved draft restored" when its popup opened again.
 */
export function isRestoredDraft(key: string): boolean {
  return !writtenThisVisit.has(key) && readDraft(key) !== null;
}

export function draftBaseVersionKey(key: string): string {
  return `${key}:baseVersion`;
}

/**
 * Read the server note version a local draft was edited from (Walkthru #579).
 * Returns undefined when no base version was recorded (or on SSR/storage errors).
 */
export function readDraftBaseVersion(key: string): number | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(draftBaseVersionKey(key));
    if (raw === null || !/^\d+$/.test(raw)) return undefined;
    return Number(raw);
  } catch {
    return undefined;
  }
}

export function writeDraftBaseVersion(key: string, version: number): void {
  if (typeof window === "undefined") return;
  if (!Number.isInteger(version) || version < 0) return;
  try {
    window.localStorage.setItem(draftBaseVersionKey(key), String(version));
  } catch {
    /* ignore */
  }
}

export function clearDraftBaseVersion(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(draftBaseVersionKey(key));
  } catch {
    /* ignore */
  }
}

export type WriteDraftOptions = {
  /** Server note version this draft was edited from. Kept stable across subsequent edits unless forceBaseVersion is set. */
  baseVersion?: number;
  /** Replace an already-stored base version (e.g. after resolving a conflict or advancing an overlapping save). */
  forceBaseVersion?: boolean;
};

/**
 * Write a draft to localStorage. Silently logs on failure in dev (quota exceeded, etc.).
 */
export function writeDraft(
  key: string,
  value: string,
  options?: WriteDraftOptions,
): void {
  if (typeof window === "undefined") return;
  writtenThisVisit.add(key);
  try {
    // The first letter of a new draft: something waits to be saved now.
    const isNew = window.localStorage.getItem(key) === null;
    window.localStorage.setItem(key, value);
    if (isNew) announceLocalRowAdded();
    if (
      typeof options?.baseVersion === "number" &&
      Number.isInteger(options.baseVersion) &&
      options.baseVersion >= 0 &&
      (options.forceBaseVersion || readDraftBaseVersion(key) === undefined)
    ) {
      window.localStorage.setItem(
        draftBaseVersionKey(key),
        String(options.baseVersion),
      );
    }
  } catch (e) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[draft-persistence] localStorage write failed", e);
    }
  }
}

/**
 * Remove a draft from localStorage. Called on successful auto-save (D-37).
 */
export function clearDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
    window.localStorage.removeItem(draftBaseVersionKey(key));
  } catch {
    /* ignore */
  }
}
