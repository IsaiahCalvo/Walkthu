"use client";

// The viewer's save calls (KAL-666). A walkthrough in an account saves
// through its server action, as before. A no-account file kept on this
// device saves to the browser's storage and never calls the server: a
// server action would send a signed-out visitor to the sign-in page.
// One file per kind of save, so each pulls in only its own server action.

import {
  createAnnotationAction as createAnnotationOnServer,
  mutateSavedAnnotationsAction as mutateSavedAnnotationsOnServer,
  type CreateAnnotationInput,
  type CreateAnnotationResult,
} from "@/app/actions/annotation-actions";
import type { AnnotationMutationResult } from "@/lib/annotation-mutation";
import { applyAnnotationMutation } from "./model";
import { isDeviceWalkthrough } from "./registry";
import { updateDeviceWalkthrough } from "./store";

const NOT_KEPT = "This change could not be kept on this device.";

function walkthroughIdOf(input: unknown): string | null {
  const id = (input as { walkthroughId?: unknown } | null)?.walkthroughId;
  return typeof id === "string" ? id : null;
}

function newId(): string {
  return crypto.randomUUID();
}
export async function createAnnotationAction(
  input: CreateAnnotationInput,
): Promise<CreateAnnotationResult> {
  if (!isDeviceWalkthrough(input?.walkthroughId)) return createAnnotationOnServer(input);
  const annotationId = input.annotationId ?? newId();
  const saved = await updateDeviceWalkthrough(input.walkthroughId, (file) =>
    applyAnnotationMutation(file, {
      walkthroughId: input.walkthroughId,
      mutationId: input.mutationId ?? newId(),
      operations: [
        {
          type: "create",
          annotationId,
          floorId: input.floorId,
          pageIndex: input.pageIndex,
          kind: input.kind,
          stroke: input.stroke,
        },
      ],
    }),
  );
  if (!saved) return { ok: false, reason: NOT_KEPT };
  if (!saved.ok) return saved;
  const row = saved.annotations[0];
  if (!row?.stroke) return { ok: false, reason: NOT_KEPT };
  return {
    ok: true,
    annotation: {
      id: row.id,
      walkthroughId: input.walkthroughId,
      floorId: input.floorId,
      pageIndex: input.pageIndex,
      kind: input.kind,
      stroke: row.stroke,
      revision: row.revision,
      updatedAt: row.updatedAt,
    },
  };
}

export async function mutateSavedAnnotationsAction(input: unknown): Promise<AnnotationMutationResult> {
  const walkthroughId = walkthroughIdOf(input);
  if (!walkthroughId || !isDeviceWalkthrough(walkthroughId)) return mutateSavedAnnotationsOnServer(input);
  const saved = await updateDeviceWalkthrough(walkthroughId, (file) => applyAnnotationMutation(file, input));
  return saved ?? { ok: false, reason: NOT_KEPT };
}
