import {
  duplicateWalkthroughAction,
  type DuplicateWalkthroughResult,
} from "@/app/actions/walkthrough-duplicate-actions";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { planLimitWords } from "@/lib/purchase-ui";

/**
 * Duplicates a walkthrough, sending as many requests as its files need: the
 * server copies a set number in each one (KAL-979). A copy that stops partway
 * is deleted again, so no empty document is left on Home.
 */
export async function duplicateWalkthrough(walkthroughId: string): Promise<DuplicateWalkthroughResult> {
  let result = await duplicateWalkthroughAction({ walkthroughId });
  const copyId = result.ok ? undefined : result.next?.walkthroughId;
  try {
    while (!result.ok && result.next) {
      result = await duplicateWalkthroughAction({ walkthroughId, next: result.next });
    }
    return result.ok ? result : { ...result, reason: planLimitWords(result.reason) };
  } finally {
    if (copyId && !result.ok) await deleteWalkthroughsAction([copyId]).catch(() => undefined);
  }
}
