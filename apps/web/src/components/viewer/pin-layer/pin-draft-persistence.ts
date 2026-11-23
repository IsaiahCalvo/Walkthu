// Pure-fn module — wraps localStorage. Asserted by pin-layer.test.ts.
// Per D-36: keys are `walkthrough:{wId}:node:{nId}:{field}` and `walkthrough:{wId}:notes`.
// Per D-37: cleared on successful auto-save (caller responsibility).
// Per D-38: survives accidental close, reload, tab close (localStorage semantics).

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

/**
 * Write a draft to localStorage. Silently logs on failure in dev (quota exceeded, etc.).
 */
export function writeDraft(key: string, value: string): void {
  if (typeof window === "undefined") return;
  writtenThisVisit.add(key);
  try {
    window.localStorage.setItem(key, value);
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
  } catch {
    /* ignore */
  }
}
