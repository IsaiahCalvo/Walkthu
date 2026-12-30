import {
  duplicateWalkthroughAction,
  type DuplicateWalkthroughResult,
} from "@/app/actions/walkthrough-duplicate-actions";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { planLimitWords } from "@/lib/purchase-ui";
import { linkProjectWalk } from "@/lib/suite/project-client";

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

/**
 * A copy sits beside its original, as in Survey and Plot: it joins the
 * projects the original is in. One this person can only view is skipped, so
 * their copy goes to no project there. False when a project they can edit
 * didn't take it.
 */
export async function keepInProjects(copyId: string, projectIds: readonly string[]): Promise<boolean> {
  let kept = true;
  for (const projectId of new Set(projectIds)) {
    try {
      await linkProjectWalk(projectId, copyId);
    } catch (error) {
      if ((error as { cause?: unknown } | null)?.cause !== 403) kept = false;
    }
  }
  return kept;
}

export const NOT_IN_PROJECT = "Duplicated, but not added to the project. Use Move to project… to add it.";
