"use client";

// The viewer's save calls (KAL-666). A walkthrough in an account saves
// through its server action, as before. A no-account file kept on this
// device saves to the browser's storage and never calls the server: a
// server action would send a signed-out visitor to the sign-in page.
// One file per kind of save, so each pulls in only its own server action.

import {
  commitImportedPdfAnnotationEditsAction as commitImportedPdfAnnotationEditsOnServer,
  type CommitImportedPdfAnnotationEditsInput,
  type CommitImportedPdfAnnotationEditsResult,
} from "@/app/actions/imported-pdf-annotation-actions";
import { applyImportedEdits } from "./model";
import { isDeviceWalkthrough } from "./registry";
import { updateDeviceWalkthrough } from "./store";

const NOT_KEPT = "This change could not be kept on this device.";

export async function commitImportedPdfAnnotationEditsAction(
  input: CommitImportedPdfAnnotationEditsInput,
): Promise<CommitImportedPdfAnnotationEditsResult> {
  if (!isDeviceWalkthrough(input?.walkthroughId)) return commitImportedPdfAnnotationEditsOnServer(input);
  const saved = await updateDeviceWalkthrough(input.walkthroughId, (file) => applyImportedEdits(file, input));
  return saved ?? { ok: false, reason: NOT_KEPT };
}
