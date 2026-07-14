"use server";

import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import type { WalkthroughAccess } from "@/lib/walkthrough-access";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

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
): Promise<WalkthroughAccess | null> {
  const { data: annotation, error } = await supabase
    .from("annotations")
    .select("id,walkthrough_id")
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

  return access;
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
        updatedAt: string;
      };
    }
  | { ok: false; reason: string };

function validateStroke(stroke: AnnotationStroke): string | null {
  if (!stroke || typeof stroke !== "object") return "Missing stroke payload.";
  if (!Array.isArray(stroke.points)) return "Stroke points must be an array.";
  if (stroke.points.length === 0) return "Stroke has no points.";
  if (stroke.points.length > 10000) return "Stroke too long (max 10000 points).";
  for (const p of stroke.points) {
    if (
      !p ||
      typeof p !== "object" ||
      !Number.isFinite(p.xPct) ||
      !Number.isFinite(p.yPct) ||
      p.xPct < 0 ||
      p.xPct > 1 ||
      p.yPct < 0 ||
      p.yPct > 1
    ) {
      return "Invalid point in stroke.";
    }
  }
  if (typeof stroke.color !== "string" || stroke.color.length === 0)
    return "Invalid stroke color.";
  if (
    !Number.isFinite(stroke.opacity) ||
    stroke.opacity < 0 ||
    stroke.opacity > 1
  )
    return "Invalid stroke opacity.";
  if (!Number.isFinite(stroke.widthPx) || stroke.widthPx <= 0 || stroke.widthPx > 200)
    return "Invalid stroke width.";
  return null;
}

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
  const strokeErr = validateStroke(input.stroke);
  if (strokeErr) return { ok: false, reason: strokeErr };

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
      stroke: input.stroke,
      client_id: randomUUID(),
    })
    .select(
      "id, walkthrough_id, floor_id, page_index, kind, stroke, updated_at",
    )
    .single();

  if (
    error ||
    !data ||
    data.walkthrough_id !== access.walkthroughId ||
    data.floor_id !== (input.floorId ?? null)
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
  const strokeErr = validateStroke(input.stroke);
  if (strokeErr) return { ok: false, reason: strokeErr };

  const user = await requireUser();
  const supabase = await createClient();
  const access = await resolveWritableAnnotation(
    supabase,
    user.id,
    input.annotationId,
  );
  if (!access) return { ok: false, reason: "Annotation unavailable." };

  const { data, error } = await supabase
    .from("annotations")
    .update({ stroke: input.stroke, updated_at: new Date().toISOString() })
    .eq("id", input.annotationId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .select("updated_at")
    .maybeSingle();

  if (error || !data) return { ok: false, reason: "Save failed." };
  return { ok: true, updatedAt: data.updated_at };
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

  const { data, error } = await supabase
    .from("annotations")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", input.annotationId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    return { ok: false, reason: "Annotation unavailable." };
  }
  return { ok: true };
}
