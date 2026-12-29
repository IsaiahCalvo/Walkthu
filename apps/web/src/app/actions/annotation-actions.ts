"use server";

import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";

import type { TextMarkup } from "@/lib/text-markup";
import type { AnnotationMeasure } from "@/lib/measure/measure-scale";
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
import { isServerTrouble, throwOnServerTrouble } from "@/lib/server-trouble";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import { isRevisionConflictCode } from "@/lib/postgres-conflict";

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
  // A mark waiting on the device is dropped on a refusal, so a database that
  // didn't answer must fail instead (server-trouble.ts).
  throwOnServerTrouble(error);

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
  penType?: CanonicalAnnotationStroke["penType"];
  penWidths?: CanonicalAnnotationStroke["penWidths"];
  lineStyle?: CanonicalAnnotationStroke["lineStyle"];
  text?: CanonicalAnnotationStroke["text"];
  shape?: CanonicalAnnotationStroke["shape"];
  measure?: AnnotationMeasure;
  pageScale?: CanonicalAnnotationStroke["pageScale"];
  textMarkup?: TextMarkup;
  stackOrder?: number;
  /** Rotation of the selection frame; the saved points are already turned. */
  rotationDeg?: number;
  locked?: boolean;
  groupId?: string;
  layerId?: string;
  image?: CanonicalAnnotationStroke["image"];
  link?: CanonicalAnnotationStroke["link"];
  audio?: CanonicalAnnotationStroke["audio"];
  counter?: CanonicalAnnotationStroke["counter"];
  subject?: string;
  note?: string;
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
    return { ok: false, reason: "Plan not found." };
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
    failOnTrouble: true,
  });
  if (!access) return { ok: false, reason: "Walkthrough unavailable." };
  if (
    floorId !== null &&
    !(await floorBelongsToWalkthrough(supabase, floorId, access.walkthroughId))
  ) {
    return { ok: false, reason: "Plan not found." };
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
  if (!result.ok) {
    // Sent before, with others in one go, and the answer got lost: it is saved.
    const { data: before } =
      input.annotationId && result.reason === "Invalid annotation mutation."
        ? await supabase
            .from("annotations")
            .select("id,stroke,version,updated_at")
            .eq("id", annotationId)
            .eq("walkthrough_id", access.walkthroughId)
            .is("deleted_at", null)
            .maybeSingle()
        : { data: null };
    if (!before || !isValidAnnotationRevision(before.version)) return result;
    return {
      ok: true,
      annotation: {
        id: before.id,
        walkthroughId: mutation.value.walkthroughId,
        floorId: createOperation.floorId,
        pageIndex: createOperation.pageIndex,
        kind: createOperation.kind,
        stroke: before.stroke as AnnotationStroke,
        revision: before.version,
        updatedAt: before.updated_at,
      },
    };
  }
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
): Promise<AnnotationMutationResult> {
  const mutation = normalizeAnnotationMutation(input);
  if (!mutation.ok) return mutation;

  await requireUser();
  const supabase = await createClient();
  return executeAnnotationMutation(supabase, mutation.value);
}

const SERVER_ANNOTATION_MUTATION_TIMEOUT_MS = 18_000;
const SERVER_ANNOTATION_TIMEOUT_REASON = "Save timed out. Try again.";

async function executeAnnotationMutation(
  supabase: SupabaseClient,
  mutation: CanonicalAnnotationMutation,
): Promise<AnnotationMutationResult> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const rpcPromise = Promise.resolve(
      supabase.rpc("mutate_saved_annotations", {
        p_walkthrough_id: mutation.walkthroughId,
        p_mutation_id: mutation.mutationId,
        p_operations: mutation.operations,
      }),
    );
    rpcPromise.catch(() => undefined);
    const outcome = await Promise.race([
      rpcPromise.then((response) => ({ timedOut: false as const, response })),
      new Promise<{ timedOut: true }>((resolve) => {
        timer = setTimeout(
          () => resolve({ timedOut: true }),
          SERVER_ANNOTATION_MUTATION_TIMEOUT_MS,
        );
      }),
    ]);
    if (outcome.timedOut) {
      return { ok: false, reason: SERVER_ANNOTATION_TIMEOUT_REASON };
    }
    const { data, error } = outcome.response;
    if (error) return { ok: false, reason: mutationErrorReason(error) };
    return parseAnnotationMutationResult(mutation, data);
  } catch (error) {
    return { ok: false, reason: mutationErrorReason(error) };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function mutationErrorReason(error: unknown): string {
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  const message =
    error && typeof error === "object" && "message" in error
      ? String(error.message)
      : "";
  if (isRevisionConflictCode(code)) return "Annotation changed. Refresh and try again.";
  // Someone deleted the mark first. That is a change of theirs, not an end to
  // what this person may do here.
  if (code === "P0002" && message === "annotation unavailable") {
    return "Annotation changed. Someone else deleted it.";
  }
  if (code === "42501" || code === "P0002") return "Annotation unavailable.";
  if (code === "22023") return "Invalid annotation mutation.";
  if (
    code === "57014" ||
    isServerTrouble(error) ||
    /statement timeout|timed?\s*out|etimedout|504|gateway timeout/i.test(message)
  ) {
    return SERVER_ANNOTATION_TIMEOUT_REASON;
  }
  return "Save failed.";
}
