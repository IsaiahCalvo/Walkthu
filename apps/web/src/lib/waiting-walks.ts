import { walksWithPendingMedia } from "@/lib/pending-media";
import { walksWithPendingRecordings } from "@/lib/pending-recordings-store";

/** Outboxes that keep one row, or one list, under `<prefix><walk>` or `<prefix><walk>#<row>`. */
const OUTBOXES = [
  "walkthru:pending-marks:",
  "walkthru:pending-mark-changes:",
  "walkthru:pending-nodes:",
  "walkthru:pending-node-changes:",
  "walkthru:comment-outbox:",
  "walkthru:form-values-waiting:",
];
const LAYERS = "walkthru:layers:";
/** Typed notes and Node titles (draft-resend.ts). */
const DRAFT = /^walkthrough:([^:]+):(?:notes|node:[^:]+:(?:notes|title))$/;

function walkOfKey(key: string): string | null {
  const outbox = OUTBOXES.find((prefix) => key.startsWith(prefix));
  if (outbox) return key.slice(outbox.length).split("#")[0] || null;
  if (key.startsWith(LAYERS)) {
    // Every opened walk keeps its layers here; only a change that waits counts.
    return /"pending":true/.test(window.localStorage.getItem(key) ?? "") ? key.slice(LAYERS.length) : null;
  }
  return DRAFT.exec(key)?.[1] ?? null;
}

/**
 * Every walk with work on this device that the server may not have yet, read
 * from the device alone. A walk can be named with nothing left to send, so
 * send-waiting.ts counts before it sends.
 */
export async function waitingWalks(): Promise<string[]> {
  const ids = new Set<string>();
  try {
    for (let at = 0; at < window.localStorage.length; at += 1) {
      const id = walkOfKey(window.localStorage.key(at) ?? "");
      if (id) ids.add(id);
    }
  } catch {
    /* the browser keeps nothing for this site */
  }
  for (const list of await Promise.all([walksWithPendingMedia(), walksWithPendingRecordings()])) {
    for (const id of list) ids.add(id);
  }
  return [...ids];
}
