import { useEffect } from "react";
import {
  updateNodeAction,
  upsertNodeNotesAction,
  upsertWalkthroughNotesAction,
} from "@/app/actions/node-actions";
import {
  clearDraft,
  draftKey,
  readDraft,
  readDraftBaseVersion,
} from "./pin-draft-persistence";
import { applyNoteSaveResult, getNoteConflict } from "./note-conflict-store";
import { enqueueNoteSave } from "./note-save-queue";
import { isTitleBeingTyped } from "./saved-node-ids";
import { isUnsavedNodeId } from "./smart-delete-behavior";

/**
 * Sends again what was typed while offline (KAL-684).
 *
 * Intended UX: notes and Node titles typed with no connection are kept as
 * drafts on this device (pin-draft-persistence.ts), and the editors show them
 * again on reopen. They used to reach the server only if the user typed in
 * that field again. Now every draft left for a walkthrough is sent when the
 * walkthrough opens and whenever the connection comes back, and cleared once
 * the server has it (unless the user changed it again meanwhile).
 *
 * Notes go through the same per-field save queue as the editors, so a resend
 * never races an editor's own save. A connection failure stops the run. A
 * refused title draft is cleared (the title field already went back to the
 * saved one); a refused note stays on the device, so no typed words are lost.
 */

type ResendActions = {
  upsertWalkthroughNotes: typeof upsertWalkthroughNotesAction;
  upsertNodeNotes: typeof upsertNodeNotesAction;
  updateNode: typeof updateNodeAction;
};

const DEFAULT_ACTIONS: ResendActions = {
  upsertWalkthroughNotes: (input) => upsertWalkthroughNotesAction(input),
  upsertNodeNotes: (input) => upsertNodeNotesAction(input),
  updateNode: (input) => updateNodeAction(input),
};

type DraftTarget =
  | { kind: "walkthrough-notes" }
  | { kind: "node-notes"; nodeId: string }
  | { kind: "node-title"; nodeId: string };

/** What a draft key saves into, or null for a key that is not a draft. */
export function draftTarget(walkthroughId: string, key: string): DraftTarget | null {
  const prefix = `walkthrough:${walkthroughId}:`;
  if (!key.startsWith(prefix)) return null;
  const rest = key.slice(prefix.length);
  if (rest === "notes") return { kind: "walkthrough-notes" };
  const match = /^node:([^:]+):(notes|title)$/.exec(rest);
  if (!match) return null;
  // A Node placed offline has no saved id yet; its drafts move to the saved
  // id once node-outbox.ts sends it.
  if (isUnsavedNodeId(match[1])) return null;
  return match[2] === "notes"
    ? { kind: "node-notes", nodeId: match[1] }
    : { kind: "node-title", nodeId: match[1] };
}

function draftKeysFor(walkthroughId: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && draftTarget(walkthroughId, key)) keys.push(key);
    }
    return keys;
  } catch {
    return [];
  }
}

/** How many typed notes and titles wait on this device (the sync status). */
export function countDrafts(walkthroughId: string): number {
  return draftKeysFor(walkthroughId).length;
}

const running = new Map<string, Promise<number>>();
/** Asked again while one was out: every draft goes once more after it. */
const askedAgain = new Set<string>();

/** Notes the server refused as they are now; they wait for the user. */
const refusedNotes = new Map<string, string>();
/** The notes waiting at the last retry, to tell a stuck one from one being typed. */
const waitingNotes = new Map<string, string>();

/**
 * Sends again the notes a failed save left on this device while the browser
 * still says "online", when no "online" event will ever come (Walkthu #1002).
 * Only a note that hasn't changed since the last call: one being typed is
 * saved by its editor. Titles are not sent here; they wait in the Node
 * outbox, and a title draft may still be half typed.
 */
export async function resendStuckNotes(
  walkthroughId: string,
  actions: ResendActions = DEFAULT_ACTIONS,
): Promise<number> {
  const stuck: string[] = [];
  for (const key of draftKeysFor(walkthroughId)) {
    if (draftTarget(walkthroughId, key)?.kind === "node-title") continue;
    const value = readDraft(key);
    if (value === null || getNoteConflict(key) || refusedNotes.get(key) === value) continue;
    if (waitingNotes.get(key) === value) stuck.push(key);
    waitingNotes.set(key, value);
  }
  if (stuck.length === 0 || running.has(walkthroughId)) return 0;
  return startResend(walkthroughId, actions, stuck);
}

/** Sends the note typed into a Node before its save landed. */
export async function resendNodeNote(
  walkthroughId: string,
  nodeId: string,
  actions: ResendActions = DEFAULT_ACTIONS,
): Promise<number> {
  const key = draftKey.node(walkthroughId, nodeId, "notes");
  return readDraft(key) === null ? 0 : resendOnce(walkthroughId, actions, [key]);
}

/** Sends every draft left for one walkthrough. Resolves with how many landed. */
export function resendDrafts(
  walkthroughId: string,
  actions: ResendActions = DEFAULT_ACTIONS,
): Promise<number> {
  const current = running.get(walkthroughId);
  if (current) {
    askedAgain.add(walkthroughId);
    return current;
  }
  return startResend(walkthroughId, actions, draftKeysFor(walkthroughId));
}

function startResend(walkthroughId: string, actions: ResendActions, keys: string[]): Promise<number> {
  const run = (async () => {
    try {
      let sent = await resendOnce(walkthroughId, actions, keys);
      while (askedAgain.delete(walkthroughId)) sent += await resendOnce(walkthroughId, actions, draftKeysFor(walkthroughId));
      return sent;
    } finally {
      askedAgain.delete(walkthroughId);
      running.delete(walkthroughId);
    }
  })();
  running.set(walkthroughId, run);
  return run;
}

async function resendOnce(walkthroughId: string, actions: ResendActions, keys: string[]): Promise<number> {
  let sent = 0;
  for (const key of keys) {
    const target = draftTarget(walkthroughId, key);
    const value = readDraft(key);
    if (!target || value === null) continue;
    // Half typed: the field saves it on blur.
    if (target.kind === "node-title" && isTitleBeingTyped(target.nodeId)) continue;

    let outcome: "sent" | "refused" | "offline" = "offline";
    const save = async () => {
      // The editor may have saved (and cleared) it while we waited in line.
      if (readDraft(key) !== value) {
        outcome = "sent";
        return;
      }
      const baseVersion =
        target.kind === "node-title" ? undefined : readDraftBaseVersion(key);
      let result: Awaited<
        | ReturnType<ResendActions["upsertWalkthroughNotes"]>
        | ReturnType<ResendActions["upsertNodeNotes"]>
        | ReturnType<ResendActions["updateNode"]>
      > | null;
      if (target.kind === "walkthrough-notes") {
        result = await actions
          .upsertWalkthroughNotes({
            walkthroughId,
            text: value,
            ...(baseVersion !== undefined ? { expectedVersion: baseVersion } : {}),
          })
          .catch(() => null);
      } else if (target.kind === "node-notes") {
        result = await actions
          .upsertNodeNotes({
            nodeId: target.nodeId,
            text: value,
            ...(baseVersion !== undefined ? { expectedVersion: baseVersion } : {}),
          })
          .catch(() => null);
      } else {
        const title = value.trim();
        if (!title) {
          clearDraft(key);
          outcome = "refused";
          return;
        }
        result = await actions.updateNode({ nodeId: target.nodeId, title }).catch(() => null);
      }
      if (!result) {
        outcome = "offline";
        return;
      }
      outcome = result.ok ? "sent" : "refused";
      if (target.kind === "node-title") {
        // A refused title is cleared, as the title field has already gone back.
        if (readDraft(key) === value) clearDraft(key);
      } else {
        // A refused note stays on this device (never drop typed words); a version
        // conflict records both versions so the open editor can show them to merge.
        if (outcome === "refused") refusedNotes.set(key, value);
        else refusedNotes.delete(key);
        applyNoteSaveResult({
          key,
          sentText: value,
          sentExpectedVersion: baseVersion,
          result,
        });
      }
    };

    if (target.kind === "node-title") await save();
    else await enqueueNoteSave(key, save);

    if (outcome === "offline") break;
    if (outcome === "sent") sent += 1;
  }
  return sent;
}

/** Sends a walkthrough's drafts when it opens and whenever the connection comes back. */
export function useResendDraftsWhenOnline(walkthroughId: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const resend = () => {
      void resendDrafts(walkthroughId);
    };
    resend();
    window.addEventListener("online", resend);
    return () => window.removeEventListener("online", resend);
  }, [walkthroughId, enabled]);
}
