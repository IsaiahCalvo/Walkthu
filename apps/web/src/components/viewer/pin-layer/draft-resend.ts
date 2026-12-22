import { useEffect } from "react";
import {
  updateNodeAction,
  upsertNodeNotesAction,
  upsertWalkthroughNotesAction,
} from "@/app/actions/node-actions";
import {
  clearDraft,
  draftIdleMs,
  readDraft,
  readDraftBaseVersion,
} from "./pin-draft-persistence";
import { applyNoteSaveResult, getNoteConflict } from "./note-conflict-store";
import { enqueueNoteSave } from "./note-save-queue";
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
  upsertWalkthroughNotes: upsertWalkthroughNotesAction,
  upsertNodeNotes: upsertNodeNotesAction,
  updateNode: updateNodeAction,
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

/** How often a draft whose save failed is tried again while the page is open (#1002). */
export const DRAFT_RETRY_MS = 20_000;
/** Typed into this recently: the editor's own save is about to run. */
const STILL_TYPING_MS = 5_000;

// What the server refused, by draft key. The same words are not sent again by
// the timer; typing more, reopening or reconnecting does send them.
const refusedValues = new Map<string, string>();

function worthRetrying(key: string): boolean {
  if (draftIdleMs(key) < STILL_TYPING_MS || getNoteConflict(key)) return false;
  return refusedValues.get(key) !== readDraft(key);
}

const running = new Map<string, Promise<number>>();

/** Sends every draft left for one walkthrough. Resolves with how many landed. */
export function resendDrafts(
  walkthroughId: string,
  actions: ResendActions = DEFAULT_ACTIONS,
  wanted: (key: string) => boolean = () => true,
): Promise<number> {
  const current = running.get(walkthroughId);
  if (current) return current;
  const run = resendOnce(walkthroughId, actions, wanted).finally(() => {
    running.delete(walkthroughId);
  });
  running.set(walkthroughId, run);
  return run;
}

async function resendOnce(
  walkthroughId: string,
  actions: ResendActions,
  wanted: (key: string) => boolean,
): Promise<number> {
  let sent = 0;
  for (const key of draftKeysFor(walkthroughId)) {
    if (!wanted(key)) continue;
    const target = draftTarget(walkthroughId, key);
    const value = readDraft(key);
    if (!target || value === null) continue;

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
      if (result.ok) refusedValues.delete(key);
      else refusedValues.set(key, value);
      if (target.kind === "node-title") {
        // A refused title is cleared, as the title field has already gone back.
        if (readDraft(key) === value) clearDraft(key);
      } else {
        // A refused note stays on this device (never drop typed words); a version
        // conflict records both versions so the open editor can show them to merge.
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

/**
 * Sends a walkthrough's drafts when it opens, whenever the connection comes
 * back, and now and then while one waits: a save that failed with the device
 * still online got no "online" event, so it waited for the next visit (#1002).
 */
export function useResendDraftsWhenOnline(walkthroughId: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const resend = () => {
      void resendDrafts(walkthroughId);
    };
    const retry = () => {
      if (document.visibilityState === "hidden" || navigator.onLine === false) return;
      if (countDrafts(walkthroughId) === 0) return;
      void resendDrafts(walkthroughId, DEFAULT_ACTIONS, worthRetrying);
    };
    resend();
    const timer = window.setInterval(retry, DRAFT_RETRY_MS);
    window.addEventListener("online", resend);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", resend);
    };
  }, [walkthroughId, enabled]);
}
