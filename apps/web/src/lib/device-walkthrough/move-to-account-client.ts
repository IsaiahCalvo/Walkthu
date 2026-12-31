// The real server actions and browser store behind a move (KAL-673). Only
// call this for someone signed in: the actions redirect a visitor to /auth.

import { mutateSavedAnnotationsAction } from "@/app/actions/annotation-actions";
import { saveAnnotationLayersAction } from "@/app/actions/annotation-layer-actions";
import { commitImportedPdfAnnotationEditsAction } from "@/app/actions/imported-pdf-annotation-actions";
import { savePageOrderAction } from "@/app/actions/page-order-actions";
import { handOverBookmarks } from "@/components/viewer/bookmarks/bookmarks-store";
import { handOverFormValues, sendFormValues } from "@/components/viewer/form-fields/form-values-store";
import { planLimitWords } from "@/lib/purchase-ui";
import { uploadAndCreateWalkthrough } from "@/lib/upload-flow";
import { moveDeviceWalkthroughToAccount, type MoveDeps, type MoveResult } from "./move-to-account";
import {
  readDeviceWalkthrough,
  readDeviceWalkthroughBytes,
  removeDeviceWalkthrough,
  updateDeviceWalkthrough,
} from "./store";

export function accountMoveDeps(onUploadProgress?: (fraction: number) => void): MoveDeps {
  return {
    upload: async (file) => {
      const result = await uploadAndCreateWalkthrough({
        file,
        onProgress: (progress) => onUploadProgress?.(progress.percent / 100),
      });
      return result.ok ? result : { ok: false, reason: planLimitWords(result.reason) };
    },
    saveLayers: saveAnnotationLayersAction,
    savePageOrder: savePageOrderAction,
    mutateMarks: mutateSavedAnnotationsAction,
    commitEdits: commitImportedPdfAnnotationEditsAction,
    saveFormValues: handOverFormValues,
    readFile: async (id) => {
      // Letters typed in the last moment are still on their way to the file.
      await sendFormValues(id);
      return readDeviceWalkthrough(id);
    },
    readBytes: (id) => readDeviceWalkthroughBytes(id),
    saveProgress: async (id, move) =>
      (await updateDeviceWalkthrough(id, (file) => ({ file: { ...file, move }, result: true }))) === true,
    remove: async (id) => {
      const move = (await readDeviceWalkthrough(id))?.move;
      if (move) await handOverBookmarks(id, move);
      return removeDeviceWalkthrough(id);
    },
    newId: () => crypto.randomUUID(),
  };
}

export function moveToAccount(id: string, onUploadProgress?: (fraction: number) => void): Promise<MoveResult> {
  return moveDeviceWalkthroughToAccount(id, accountMoveDeps(onUploadProgress));
}
