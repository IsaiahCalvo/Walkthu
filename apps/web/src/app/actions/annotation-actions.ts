"use server";

import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import {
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
  if (!access || access.walkthroughId !== annotation.walkthrough_id) return null;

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
    !error &&
    floor?.id === floorId &&
    floor.walkthrough_id === walkthroughId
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
};

export type CreateAnnotationInput = {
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
  if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0)
    return { ok: false, reason: "Invalid page index." };
  if (input.kind !== "pen" && input.kind !== "highlighter")
    return { ok: false, reason: "Invalid annotation kind." };
  const normalizedStroke = normalizeAnnotationStroke(input.stroke);
  if (!normalizedStroke.ok) {
    return { ok: false, reason: "Invalid annotation stroke." };
  }

  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough unavailable." };
  if (
    input.floorId !== null &&
    !(await floorBelongsToWalkthrough(
      supabase,
      input.floorId,
      access.walkthroughId,
    ))
  ) {
    return { ok: false, reason: "Floor not found." };
  }

  const { data, error } = await supabase
    .from("annotations")
    .insert({
      owner_id: access.actorId,
      organization_id: access.organizationId,
      walkthrough_id: access.walkthroughId,
      floor_id: input.floorId ?? null,
      page_index: input.pageIndex,
      kind: input.kind,
      stroke: normalizedStroke.value,
      client_id: randomUUID(),
    })
    .select(
      "id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at",
    )
    .single();

  if (
    error ||
    !data ||
    data.walkthrough_id !== access.walkthroughId ||
    data.floor_id !== (input.floorId ?? null) ||
    !isValidAnnotationRevision(data.version)
  ) {
    return { ok: false, reason: "Save failed." };
  }

  return {
    ok: true,
    annotation: {
      id: data.id,
      walkthroughId: data.walkthrough_id,
      floorId: data.floor_id,
      pageIndex: data.page_index,
      kind: data.kind as "pen" | "highlighter",
      stroke: data.stroke as AnnotationStroke,
      revision: data.version,
      updatedAt: data.updated_at,
    },
  };
}

export type UpdateAnnotationInput = {
  annotationId: string;
  stroke: AnnotationStroke;
};
export type UpdateAnnotationResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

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

export type DeleteAnnotationResult = { ok: true } | { ok: false; reason: string };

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
): Promise<AnnotationMutationResult> {
  const mutation = normalizeAnnotationMutation(input);
  if (!mutation.ok) return mutation;

  await requireUser();
  const supabase = await createClient();
  return executeAnnotationMutation(supabase, mutation.value);
}

async function executeAnnotationMutation(
  supabase: SupabaseClient,
  mutation: CanonicalAnnotationMutation,
): Promise<AnnotationMutationResult> {
  try {
    const { data, error } = await supabase.rpc("mutate_saved_annotations", {
      p_walkthrough_id: mutation.walkthroughId,
      p_mutation_id: mutation.mutationId,
      p_operations: mutation.operations,
    });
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
