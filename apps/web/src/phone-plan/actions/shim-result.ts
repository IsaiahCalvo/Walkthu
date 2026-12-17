// What the phone plan page answers for a server call it does not make
// (KAL-953 step 2). The page has no server: native saves Nodes and marks;
// photos, comments, layers, stamps and PDF shape edits stay in native's own
// screens for now.
import type { BridgeReply } from "@walkthrough/shared";

/** The person kept the Node at native's question: no error, nothing to show. */
export const NODE_KEPT = "Kept.";

export const NOT_ON_PHONE_PLAN = "This isn't on the phone plan yet. Use the web app for it.";

export function notOnPhonePlan<T>(): Promise<T> {
  return Promise.resolve({ ok: false, reason: NOT_ON_PHONE_PLAN } as T);
}

/**
 * A failed reply as the web's own code reads a failed save. Never
 * "unreachable": native's store is on the phone, so a save that got no
 * answer failed, and the web's own offline queue (which only the browser
 * app drains) must not keep it.
 */
export function failed(reply: Extract<BridgeReply, { ok: false }>): { ok: false; reason: string } {
  return { ok: false, reason: reply.reason || "The app could not save that." };
}
