// The phone plan page's stand-in for @/app/actions/annotation-actions
// (KAL-953 step 2): marks are saved by native's offline store (one local
// transaction and one outbox operation per change) over the bridge.
import type * as Server from "@/app/actions/annotation-actions";
import type { AnnotationMutationRow } from "@/lib/annotation-mutation";
import type { BridgeMark } from "@walkthrough/shared";
import { phonePlanBridge } from "../bridge";
import { failed } from "./shim-result";

export type * from "@/app/actions/annotation-actions";

export const createAnnotationAction: typeof Server.createAnnotationAction = async (input) => {
  const reply = await phonePlanBridge().request("marks.create", {
    walkthroughId: input.walkthroughId,
    annotationId: input.annotationId,
    mutationId: input.mutationId,
    floorId: input.floorId ?? "",
    pageIndex: input.pageIndex,
    kind: input.kind,
    stroke: input.stroke,
  });
  if (!reply.ok) return failed(reply);
  const mark = reply.value as BridgeMark;
  return {
    ok: true,
    annotation: {
      id: mark.id,
      walkthroughId: input.walkthroughId,
      floorId: mark.floorId,
      pageIndex: mark.pageIndex,
      kind: mark.kind,
      stroke: mark.stroke as typeof input.stroke,
      revision: mark.revision,
      updatedAt: mark.updatedAt,
    },
  };
};

export const mutateSavedAnnotationsAction: typeof Server.mutateSavedAnnotationsAction = async (input) => {
  const mutation = input as { walkthroughId?: unknown; mutationId?: unknown; operations?: unknown };
  if (
    typeof mutation?.walkthroughId !== "string" ||
    typeof mutation.mutationId !== "string" ||
    !Array.isArray(mutation.operations)
  ) {
    return { ok: false, reason: "Invalid annotation mutation." };
  }
  const reply = await phonePlanBridge().request("marks.mutate", {
    walkthroughId: mutation.walkthroughId,
    mutationId: mutation.mutationId,
    operations: mutation.operations,
  });
  if (!reply.ok) return failed(reply);
  const value = reply.value as { mutationId?: string; annotations?: AnnotationMutationRow[] } | null;
  return {
    ok: true,
    mutationId: value?.mutationId ?? mutation.mutationId,
    annotations: Array.isArray(value?.annotations) ? value.annotations : [],
  };
};
