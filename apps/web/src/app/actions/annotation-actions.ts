"use server";
import {commitDrawingHistory} from "@/lib/drawing-history-mutation";
import type {HistoryDirection} from "@/lib/drawing-history";

import type { AnnotationTextMarkup } from "@/lib/annotation-text-markup";
import type { AnnotationText } from "@/lib/annotation-text";

import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import {
  ANNOTATION_MUTATION_LIMITS,
  isValidAnnotationRevision,
  normalizeAnnotationMutation,
  normalizeAnnotationStroke,
  parseAnnotationMutationResult,
  type AnnotationMutationResult,
  type CanonicalAnnotationMutation,
} from "@/lib/annotation-mutation";
import type { WalkthroughAccess } from "@/lib/walkthrough-access";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type WritableAnnotationAccess = WalkthroughAccess & {
  annotationRevision: number;
};

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

async function resolveWritableAnnotation(
  supabase: SupabaseClient,
  userId: string,
  annotationId: string,
): Promise<WritableAnnotationAccess | null> {
  const { data: annotation, error } = await supabase
    .from("annotations")
    .select("id,walkthrough_id,version")
    .eq("id", annotationId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error || !annotation) return null;

  const access = await authorizeWalkthroughAction({
    supabase,
    userId,
    walkthroughId: annotation.walkthrough_id,
    permission: "write",
  });
  if (!access || access.walkthroughId !== annotation.walkthrough_id)
    return null;

  if (!isValidAnnotationRevision(annotation.version)) return null;
  return { ...access, annotationRevision: annotation.version };
}

async function floorBelongsToWalkthrough(
  supabase: SupabaseClient,
  floorId: string,
  walkthroughId: string,
): Promise<boolean> {
  const { data: floor, error } = await supabase
    .from("floors")
    .select("id,walkthrough_id")
    .eq("id", floorId)
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();

  return (
    !error && floor?.id === floorId && floor.walkthrough_id === walkthroughId
  );
}

// Canvas pen/highlighter mutations leave rendering updates to optimistic
// client state, so these actions intentionally do not revalidate the route.

export type AnnotationStroke = {
  points: Array<{ xPct: number; yPct: number }>;
  geometry?:
    | {
        type: "centerline";
        segments: Array<Array<{ xPct: number; yPct: number }>>;
      }
    | {
        type: "outline";
        polygons: Array<Array<Array<{ xPct: number; yPct: number }>>>;
      };
  color: string;
  opacity: number;
  widthPx: number;
  lineStyle?: "solid" | "dashed" | "dotted" | "cloud";
  locked?: boolean;
  order?: number;
  stackOrder?:number;
  text?: AnnotationText;
  textMarkup?: AnnotationTextMarkup;
  shape?: import("@/lib/annotation-shape").AnnotationShape;
  measure?: import("@/lib/annotation-shape").AnnotationMeasure;
  pageScale?: import("@/lib/annotation-shape").MeasureScale;
};

export type CreateAnnotationInput = {
  annotationId?: string;
  mutationId?: string;
  walkthroughId: string;
  floorId: string | null;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: AnnotationStroke;
};
export type CreateAnnotationResult =
  | {
      ok: true;
      annotation: {
        id: string;
        walkthroughId: string;
        floorId: string | null;
        pageIndex: number;
        kind: "pen" | "highlighter";
        stroke: AnnotationStroke;
        revision: number;
        updatedAt: string;
      };
    }
  | { ok: false; reason: string };

export async function createAnnotationAction(
  input: CreateAnnotationInput,
): Promise<CreateAnnotationResult> {
  if (!input || typeof input !== "object" || !isUuid(input.walkthroughId)) {
    return { ok: false, reason: "Missing walkthrough." };
  }
  if (input.floorId !== null && !isUuid(input.floorId)) {
    return { ok: false, reason: "Floor not found." };
  }
  if (input.annotationId !== undefined && !isUuid(input.annotationId)) {
    return { ok: false, reason: "Missing annotation id." };
  }
  if (input.mutationId !== undefined && !isUuid(input.mutationId)) {
    return { ok: false, reason: "Invalid annotation mutation." };
  }
  if (
    !Number.isInteger(input.pageIndex) ||
    input.pageIndex < 0 ||
    input.pageIndex > ANNOTATION_MUTATION_LIMITS.maxPageIndex
  )
    return { ok: false, reason: "Invalid page index." };
  if (input.kind !== "pen" && input.kind !== "highlighter")
    return { ok: false, reason: "Invalid annotation kind." };
  const normalizedStroke = normalizeAnnotationStroke(input.stroke);
  if (!normalizedStroke.ok) {
    return { ok: false, reason: "Invalid annotation stroke." };
  }
  const walkthroughId = input.walkthroughId.toLowerCase();
  const floorId = input.floorId?.toLowerCase() ?? null;

  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough unavailable." };
  if (
    floorId !== null &&
    !(await floorBelongsToWalkthrough(supabase, floorId, access.walkthroughId))
  ) {
    return { ok: false, reason: "Floor not found." };
  }

  const annotationId = input.annotationId?.toLowerCase() ?? randomUUID();
  const mutation = normalizeAnnotationMutation({
    walkthroughId: access.walkthroughId,
    mutationId: input.mutationId?.toLowerCase() ?? randomUUID(),
    operations: [
      {
        type: "create",
        annotationId,
        floorId,
        pageIndex: input.pageIndex,
        kind: input.kind,
        stroke: normalizedStroke.value,
      },
    ],
  });
  if (!mutation.ok) return { ok: false, reason: mutation.reason };
  const createOperation = mutation.value.operations[0];
  if (!createOperation || createOperation.type !== "create") {
    return { ok: false, reason: "Save failed." };
  }
  const result = await executeAnnotationMutation(supabase, mutation.value);
  if (!result.ok) return result;
  const annotation = result.annotations[0];
  if (!annotation?.stroke) return { ok: false, reason: "Save failed." };

  return {
    ok: true,
    annotation: {
      id: annotation.id,
      walkthroughId: mutation.value.walkthroughId,
      floorId: createOperation.floorId,
      pageIndex: createOperation.pageIndex,
      kind: createOperation.kind,
      stroke: annotation.stroke,
      revision: annotation.revision,
      updatedAt: annotation.updatedAt,
    },
  };
}

export type UpdateAnnotationInput = {
  annotationId: string;
  stroke: AnnotationStroke;
};
export type UpdateAnnotationResult =
  { ok: true; updatedAt: string } | { ok: false; reason: string };

export async function updateAnnotationAction(
  input: UpdateAnnotationInput,
): Promise<UpdateAnnotationResult> {
  if (!input || typeof input !== "object" || !isUuid(input.annotationId)) {
    return { ok: false, reason: "Missing annotation id." };
  }
  if (!normalizeAnnotationStroke(input.stroke).ok) {
    return { ok: false, reason: "Invalid annotation stroke." };
  }

  const user = await requireUser();
  const supabase = await createClient();
  const access = await resolveWritableAnnotation(
    supabase,
    user.id,
    input.annotationId,
  );
  if (!access) return { ok: false, reason: "Annotation unavailable." };
  const annotationRevision = access.annotationRevision;
  const mutation = normalizeAnnotationMutation({
    walkthroughId: access.walkthroughId,
    mutationId: randomUUID(),
    operations: [
      {
        type: "update",
        annotationId: input.annotationId,
        expectedRevision: annotationRevision,
        stroke: input.stroke,
      },
    ],
  });
  if (!mutation.ok) return { ok: false, reason: mutation.reason };
  const result = await executeAnnotationMutation(supabase, mutation.value);
  if (!result.ok) return result;
  return { ok: true, updatedAt: result.annotations[0]!.updatedAt };
}

export type DeleteAnnotationResult =
  { ok: true } | { ok: false; reason: string };

export async function deleteAnnotationAction(input: {
  annotationId: string;
}): Promise<DeleteAnnotationResult> {
  if (!input || typeof input !== "object" || !isUuid(input.annotationId)) {
    return { ok: false, reason: "Missing annotation id." };
  }

  const user = await requireUser();
  const supabase = await createClient();
  const access = await resolveWritableAnnotation(
    supabase,
    user.id,
    input.annotationId,
  );
  if (!access) return { ok: false, reason: "Annotation unavailable." };
  const annotationRevision = access.annotationRevision;
  const mutation = normalizeAnnotationMutation({
    walkthroughId: access.walkthroughId,
    mutationId: randomUUID(),
    operations: [
      {
        type: "delete",
        annotationId: input.annotationId,
        expectedRevision: annotationRevision,
      },
    ],
  });
  if (!mutation.ok) return { ok: false, reason: mutation.reason };
  const result = await executeAnnotationMutation(supabase, mutation.value);
  return result.ok ? { ok: true } : result;
}

export async function mutateSavedAnnotationsAction(
  input: unknown,
  direction: HistoryDirection = "commit",
): Promise<AnnotationMutationResult> {
  const mutation = normalizeAnnotationMutation(input);
  if (!mutation.ok) return mutation;

  await requireUser();
  const supabase = await createClient();
  return executeAnnotationMutation(supabase, mutation.value, direction);
}

async function executeAnnotationMutation(
  supabase: SupabaseClient,
  mutation: CanonicalAnnotationMutation,
  direction: HistoryDirection = "commit",
): Promise<AnnotationMutationResult> {
  try {
    const { data, error } = await commitDrawingHistory(supabase,"native",{
      p_walkthrough_id: mutation.walkthroughId,
      p_mutation_id: mutation.mutationId,
      p_operations: mutation.operations,
    },direction);
    if (error) return { ok: false, reason: mutationErrorReason(error) };
    return parseAnnotationMutationResult(mutation, data);
  } catch {
    return { ok: false, reason: "Save failed." };
  }
}

function mutationErrorReason(error: unknown): string {
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  if (code === "40001") return "Annotation changed. Refresh and try again.";
  if (code === "42501" || code === "P0002") return "Annotation unavailable.";
  if (code === "22023") return "Invalid annotation mutation.";
  return "Save failed.";
}
