import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";

/**
 * How many go in one call. The action checks each document by itself, up to
 * two database calls each, and Cloudflare stops a request at 50 (KAL-979).
 */
export const DELETE_CHUNK = 20;

export type ChunkedDeleteResult = {
  /** Gone (already gone counts, as the action says). */
  deleted: string[];
  /** Still there. */
  failed: string[];
  /** The first refusal's words, when something failed. */
  reason: string | null;
};

/**
 * Deletes documents forever, twenty at a time, and adds up what happened (KAL-931
 * D13). A chunk that fails leaves
 * the others' results standing.
 */
export async function deleteWalkthroughsInChunks(
  ids: readonly string[],
  remove: (ids: string[]) => ReturnType<typeof deleteWalkthroughsAction> = deleteWalkthroughsAction,
): Promise<ChunkedDeleteResult> {
  const unique = [...new Set(ids)];
  const deleted: string[] = [];
  const failed: string[] = [];
  let reason: string | null = null;
  for (let at = 0; at < unique.length; at += DELETE_CHUNK) {
    const chunk = unique.slice(at, at + DELETE_CHUNK);
    let result: Awaited<ReturnType<typeof deleteWalkthroughsAction>>;
    try {
      result = await remove(chunk);
    } catch {
      result = { ok: false, reason: "Check your connection and try again." };
    }
    if (result.ok) deleted.push(...chunk);
    else {
      failed.push(...chunk);
      reason ??= result.reason;
    }
  }
  return { deleted, failed, reason };
}
