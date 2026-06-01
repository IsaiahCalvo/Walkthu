"use server";

import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";

// =============================================================================
// VIEW-08 / DRAW-01..03 — Floor-plan canvas pen + highlighter annotations.
// All return discriminated unions; never call redirect(). No revalidatePath —
// matches the optimistic-no-revalidate chassis from Phase 03.5 (Plan 03-09).
// =============================================================================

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
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId) return { ok: false, reason: "Missing walkthrough." };
  if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0)
    return { ok: false, reason: "Invalid page index." };
  if (input.kind !== "pen" && input.kind !== "highlighter")
    return { ok: false, reason: "Invalid annotation kind." };
  const strokeErr = validateStroke(input.stroke);
  if (strokeErr) return { ok: false, reason: strokeErr };

  const { data, error } = await supabase
    .from("annotations")
    .insert({
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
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

  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Save failed." };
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
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.annotationId) return { ok: false, reason: "Missing annotation id." };
  const strokeErr = validateStroke(input.stroke);
  if (strokeErr) return { ok: false, reason: strokeErr };

  const { data, error } = await supabase
    .from("annotations")
    .update({ stroke: input.stroke, updated_at: new Date().toISOString() })
    .eq("id", input.annotationId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .select("updated_at")
    .single();

  if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
  return { ok: true, updatedAt: data.updated_at };
}

export type DeleteAnnotationResult = { ok: true } | { ok: false; reason: string };

export async function deleteAnnotationAction(input: {
  annotationId: string;
}): Promise<DeleteAnnotationResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.annotationId) return { ok: false, reason: "Missing annotation id." };

  const { error } = await supabase
    .from("annotations")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", input.annotationId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);

  if (error) return { ok: false, reason: error.message };
  return { ok: true };
}
