// The phone plan page's stand-in for @/app/actions/imported-pdf-annotation-actions
// (KAL-953 step 2): PDF shape edits stay in native's PDF sheet editor.
import type * as Server from "@/app/actions/imported-pdf-annotation-actions";
import { notOnPhonePlan } from "./shim-result";

export type * from "@/app/actions/imported-pdf-annotation-actions";

export const commitImportedPdfAnnotationEditsAction: typeof Server.commitImportedPdfAnnotationEditsAction = () =>
  notOnPhonePlan();
