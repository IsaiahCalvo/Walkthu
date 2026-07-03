"use server";

import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import {
  validateImportedAnnotationEdit,
  type ImportedAnnotationEdit,
} from "@/components/viewer/pdf-imported-annotation-edits";
import { createClient } from "@/utils/supabase/server";

// =============================================================================
// VIEW-08 / DRAW-01..03 — Floor-plan canvas pen + highlighter annotations.
// All return discriminated unions; never call redirect(). No revalidatePath —
// matches the optimistic-no-revalidate chassis from Phase 03.5 (Plan 03-09).
// =============================================================================

export type AnnotationStrokePoint = { xPct: number; yPct: number };

// Shape strokes (rect / ellipse / line / arrow) ride this same payload: the
// `shape` marker is the discriminator and `points` carries the shape's anchor
// points (rect/ellipse = 4 frame corners, line/arrow = 2 endpoints) in the
// normal percent-space array. DB rows persist under kind='pen'; the marker in
// the payload is what tells readers/renderers it's a shape. Anchor points ride
// the regular `points` array so every selection transform is the same affine
// point map freehand ink uses, and pre-shape readers still see usable points.
export const ANNOTATION_SHAPE_KINDS = [
  "rect",
  "ellipse",
  "line",
  "arrow",
] as const;
export type AnnotationShapeKind = (typeof ANNOTATION_SHAPE_KINDS)[number];

// Anchor-point count each shape kind stores in `points` (kept here at the
// trust boundary so validation doesn't depend on a client module).
const SHAPE_ANCHOR_COUNT: Record<AnnotationShapeKind, number> = {
  rect: 4,
  ellipse: 4,
  line: 2,
  arrow: 2,
};

export type AnnotationStroke = {
  // For freehand strokes: the drawn centerline. For outline strokes (see
  // `outline` below): a copy of the outer ring, kept so pre-outline readers
  // (read-model mapper, marquee geometry attributes) still see a usable
  // points array. For shapes: the shape's anchor points (see `shape`).
  points: AnnotationStrokePoint[];
  color: string;
  opacity: number;
  widthPx: number;
  // Present after a partial erase converted the stroke to a filled polygon
  // ("cookie-cutter" erase). rings[0] is the outer boundary, the rest are
  // holes; all coordinates are percent-of-page like `points`.
  outline?: { rings: AnnotationStrokePoint[][] };
  // Present for shape strokes; `kind` is the shape discriminator. `points`
  // then holds the shape's anchor points instead of a freehand centerline.
  shape?: { kind: AnnotationShapeKind };
};

export type CreateAnnotationInput = {
  walkthroughId: string;
  floorId: string | null;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: AnnotationStroke;
  // Optional client-supplied row id. Used by undo to recreate a deleted
  // annotation with its ORIGINAL id (id-stable restore, audit §5.3) so the
  // stack, selection state, and any dangling references stay valid. Must be a
  // v1–v5 UUID; the insert is owner-scoped, so a collision with another owner's
  // row can't leak, and a collision with the caller's own live row is rejected
  // by the primary key. When omitted, the DB assigns a fresh id as before.
  clientRowId?: string;
};

// Matches the UUID guard used elsewhere in the app (walkthrough-read-model).
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}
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

function validatePoints(
  points: AnnotationStrokePoint[],
  label: string,
): string | null {
  for (const p of points) {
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
      return `Invalid point in ${label}.`;
    }
  }
  return null;
}

function validateStroke(stroke: AnnotationStroke): string | null {
  if (!stroke || typeof stroke !== "object") return "Missing stroke payload.";
  if (!Array.isArray(stroke.points)) return "Stroke points must be an array.";
  if (stroke.points.length === 0) return "Stroke has no points.";
  if (stroke.points.length > 10000) return "Stroke too long (max 10000 points).";
  const pointsErr = validatePoints(stroke.points, "stroke");
  if (pointsErr) return pointsErr;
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
  if (stroke.outline !== undefined) {
    const outlineErr = validateOutline(stroke.outline);
    if (outlineErr) return outlineErr;
  }
  if (stroke.shape !== undefined) {
    const shapeErr = validateShape(stroke);
    if (shapeErr) return shapeErr;
  }
  return null;
}

// Strict validation of the `shape` extension. Point ranges/finiteness are
// covered by validatePoints above; this asserts the marker structure plus
// shape-specific invariants (exact anchor count, no outline coexistence).
function validateShape(stroke: AnnotationStroke): string | null {
  const shape = stroke.shape;
  if (!shape || typeof shape !== "object") return "Invalid shape payload.";
  const keys = Object.keys(shape);
  if (keys.length !== 1 || keys[0] !== "kind")
    return "Unexpected shape fields.";
  if (
    typeof shape.kind !== "string" ||
    !(ANNOTATION_SHAPE_KINDS as readonly string[]).includes(shape.kind)
  )
    return "Invalid shape kind.";
  if (stroke.outline !== undefined) return "Shape cannot carry an outline.";
  if (stroke.points.length !== SHAPE_ANCHOR_COUNT[shape.kind])
    return "Wrong anchor count for shape.";
  return null;
}

function validateOutline(outline: AnnotationStroke["outline"]): string | null {
  if (!outline || typeof outline !== "object")
    return "Invalid stroke outline.";
  if (!Array.isArray(outline.rings)) return "Outline rings must be an array.";
  if (outline.rings.length === 0) return "Outline has no rings.";
  if (outline.rings.length > 32) return "Outline has too many rings (max 32).";
  let totalPoints = 0;
  for (const ring of outline.rings) {
    if (!Array.isArray(ring)) return "Invalid outline ring.";
    if (ring.length < 3) return "Outline ring needs at least 3 points.";
    totalPoints += ring.length;
    if (totalPoints > 20000) return "Outline too large (max 20000 points).";
    const ringErr = validatePoints(ring, "outline ring");
    if (ringErr) return ringErr;
  }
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
  // Reject a malformed client-supplied id rather than silently minting a fresh
  // one — an undo that expected id-stable restore must fail loudly, not create
  // a duplicate-looking row under a new id.
  if (input.clientRowId !== undefined && !isUuid(input.clientRowId))
    return { ok: false, reason: "Invalid annotation id." };

  // Id-stable restore (undo of a delete). Deletes are SOFT (deleted_at set), so
  // the original row still occupies its primary key — a plain insert of the
  // same id would collide. When a client id is supplied, first try to revive an
  // owner-scoped tombstone in place; only insert fresh if none exists. This is
  // the smaller sound change vs. a separate undelete action: the create call
  // site stays single, and the revive is owner-scoped so it can't touch another
  // user's row.
  if (input.clientRowId) {
    const { data: revived, error: reviveErr } = await supabase
      .from("annotations")
      .update({
        stroke: input.stroke,
        floor_id: input.floorId ?? null,
        page_index: input.pageIndex,
        kind: input.kind,
        deleted_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.clientRowId)
      .eq("owner_id", user.id)
      .not("deleted_at", "is", null)
      .select(
        "id, walkthrough_id, floor_id, page_index, kind, stroke, updated_at",
      )
      .maybeSingle();
    if (reviveErr) return { ok: false, reason: reviveErr.message };
    if (revived) {
      return {
        ok: true,
        annotation: {
          id: revived.id,
          walkthroughId: revived.walkthrough_id,
          floorId: revived.floor_id,
          pageIndex: revived.page_index,
          kind: revived.kind as "pen" | "highlighter",
          stroke: revived.stroke as AnnotationStroke,
          updatedAt: revived.updated_at,
        },
      };
    }

    // No tombstone to revive. Before inserting, check whether the row is
    // already LIVE at this id (owner-scoped). This makes the id-stable create
    // idempotent under re-application: a batch undo/redo whose members
    // partially failed parks the whole command, and re-running it replays
    // applyCreate on rows that already succeeded the first time. Without this
    // guard the explicit-id insert below collides on the primary key and
    // returns { ok: false } forever, so the batch could never fully undo/redo
    // (audit §5.6). Treating "already live at this id" as success lets the
    // stack converge — the desired end-state (row live) is already met.
    const { data: live, error: liveErr } = await supabase
      .from("annotations")
      .select(
        "id, walkthrough_id, floor_id, page_index, kind, stroke, updated_at",
      )
      .eq("id", input.clientRowId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (liveErr) return { ok: false, reason: liveErr.message };
    if (live) {
      return {
        ok: true,
        annotation: {
          id: live.id,
          walkthroughId: live.walkthrough_id,
          floorId: live.floor_id,
          pageIndex: live.page_index,
          kind: live.kind as "pen" | "highlighter",
          stroke: live.stroke as AnnotationStroke,
          updatedAt: live.updated_at,
        },
      };
    }
  }

  const { data, error } = await supabase
    .from("annotations")
    .insert({
      // Undo-restore path supplies the original id when no tombstone survived
      // to revive; new draws let the DB default assign one. RLS scopes to owner.
      ...(input.clientRowId ? { id: input.clientRowId } : {}),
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

// =============================================================================
// Partial erase — atomically replace strokes with their surviving fragments.
// One drag sweep = one call = one DB transaction (erase_annotation_strokes
// RPC, migration 20260701090000). Each erasure tombstones the original row
// and inserts 0..N fragment rows that inherit the original's floor/page/kind.
// =============================================================================

export type EraseAnnotationStrokesInput = {
  walkthroughId: string;
  erasures: Array<{
    annotationId: string;
    /** Empty array = stroke fully erased (tombstone only). */
    fragments: AnnotationStroke[];
  }>;
};

export type ErasedFragmentRecord = {
  id: string;
  walkthroughId: string;
  floorId: string | null;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: AnnotationStroke;
  updatedAt: string;
};

export type EraseAnnotationStrokesResult =
  | {
      ok: true;
      results: Array<{
        annotationId: string;
        /** "missing" = row was already deleted server-side; no fragments kept. */
        status: "replaced" | "missing";
        fragments: ErasedFragmentRecord[];
      }>;
    }
  | { ok: false; reason: string };

const MAX_ERASURES_PER_CALL = 100;
const MAX_FRAGMENTS_PER_ANNOTATION = 64;

type RpcFragmentRow = {
  id: string;
  walkthrough_id: string;
  floor_id: string | null;
  page_index: number;
  kind: string;
  stroke: AnnotationStroke;
  updated_at: string;
};
type RpcEraseResult = {
  annotation_id: string;
  status: "replaced" | "missing";
  fragments: RpcFragmentRow[];
};

export async function eraseAnnotationStrokesAction(
  input: EraseAnnotationStrokesInput,
): Promise<EraseAnnotationStrokesResult> {
  await requireUser();
  const supabase = await createClient();

  if (!input || typeof input !== "object")
    return { ok: false, reason: "Missing erase payload." };
  if (!input.walkthroughId) return { ok: false, reason: "Missing walkthrough." };
  if (!Array.isArray(input.erasures) || input.erasures.length === 0)
    return { ok: false, reason: "No erasures provided." };
  if (input.erasures.length > MAX_ERASURES_PER_CALL)
    return { ok: false, reason: `Too many erasures (max ${MAX_ERASURES_PER_CALL}).` };

  const seen = new Set<string>();
  for (const erasure of input.erasures) {
    if (!erasure || typeof erasure.annotationId !== "string" || !erasure.annotationId)
      return { ok: false, reason: "Missing annotation id in erasure." };
    if (seen.has(erasure.annotationId))
      return { ok: false, reason: "Duplicate annotation id in erasure batch." };
    seen.add(erasure.annotationId);
    if (!Array.isArray(erasure.fragments))
      return { ok: false, reason: "Erasure fragments must be an array." };
    if (erasure.fragments.length > MAX_FRAGMENTS_PER_ANNOTATION)
      return {
        ok: false,
        reason: `Too many fragments (max ${MAX_FRAGMENTS_PER_ANNOTATION}).`,
      };
    for (const fragment of erasure.fragments) {
      const fragmentErr = validateStroke(fragment);
      if (fragmentErr) return { ok: false, reason: fragmentErr };
    }
  }

  const { data, error } = await supabase.rpc("erase_annotation_strokes", {
    p_walkthrough_id: input.walkthroughId,
    p_erasures: input.erasures.map((erasure) => ({
      annotation_id: erasure.annotationId,
      fragments: erasure.fragments,
    })),
  });

  if (error) return { ok: false, reason: error.message };

  const rows = (Array.isArray(data) ? data : []) as RpcEraseResult[];
  return {
    ok: true,
    results: rows.map((row) => ({
      annotationId: row.annotation_id,
      status: row.status === "replaced" ? "replaced" : "missing",
      fragments: (row.fragments ?? []).map((fragment) => ({
        id: fragment.id,
        walkthroughId: fragment.walkthrough_id,
        floorId: fragment.floor_id,
        pageIndex: fragment.page_index,
        kind: fragment.kind === "highlighter" ? "highlighter" : "pen",
        stroke: fragment.stroke,
        updatedAt: fragment.updated_at,
      })),
    })),
  };
}

// =============================================================================
// Imported-PDF-annotation edits — annotations baked into an uploaded PDF get
// their move/resize/rotate/hide state persisted as kind='imported-edit' rows
// (migration 20260702090000). The `stroke` column carries the edit payload
// keyed by the pdfjs annotation id; one live row per source annotation is
// enforced by a partial unique index. Read-model stroke mapping filters this
// kind out, so these rows never reach the stroke layer.
// =============================================================================

export type SaveImportedAnnotationEditInput = {
  walkthroughId: string;
  floorId: string | null;
  pageIndex: number;
  edit: ImportedAnnotationEdit;
};

export type SaveImportedAnnotationEditResult =
  | { ok: true; id: string; updatedAt: string }
  | { ok: false; reason: string };

function validateImportedEditScope(input: {
  walkthroughId?: string;
  floorId?: string | null;
  pageIndex?: number;
}): string | null {
  if (!input || typeof input !== "object") return "Missing payload.";
  if (!input.walkthroughId || typeof input.walkthroughId !== "string")
    return "Missing walkthrough.";
  if (!Number.isInteger(input.pageIndex) || (input.pageIndex as number) < 0)
    return "Invalid page index.";
  if (
    input.floorId !== null &&
    (typeof input.floorId !== "string" || input.floorId.length === 0)
  )
    return "Invalid floor id.";
  return null;
}

export async function saveImportedAnnotationEditAction(
  input: SaveImportedAnnotationEditInput,
): Promise<SaveImportedAnnotationEditResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const scopeErr = validateImportedEditScope(input);
  if (scopeErr) return { ok: false, reason: scopeErr };
  const editErr = validateImportedAnnotationEdit(input.edit);
  if (editErr) return { ok: false, reason: editErr };

  // Persist exactly the validated shape — never spread the client object.
  const payload: ImportedAnnotationEdit = {
    sourceId: input.edit.sourceId,
    box: {
      leftPct: input.edit.box.leftPct,
      topPct: input.edit.box.topPct,
      widthPct: input.edit.box.widthPct,
      heightPct: input.edit.box.heightPct,
    },
    rotationDeg: input.edit.rotationDeg,
    hidden: input.edit.hidden,
  };

  let findQuery = supabase
    .from("annotations")
    .select("id")
    .eq("walkthrough_id", input.walkthroughId)
    .eq("owner_id", user.id)
    .eq("kind", "imported-edit")
    .eq("page_index", input.pageIndex)
    .eq("stroke->>sourceId", payload.sourceId)
    .is("deleted_at", null);
  findQuery =
    input.floorId === null
      ? findQuery.is("floor_id", null)
      : findQuery.eq("floor_id", input.floorId);
  const { data: existing, error: findErr } = await findQuery
    .limit(1)
    .maybeSingle();
  if (findErr) return { ok: false, reason: findErr.message };

  if (existing) {
    const { data, error } = await supabase
      .from("annotations")
      .update({ stroke: payload, updated_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("owner_id", user.id)
      .select("id, updated_at")
      .single();
    if (error || !data) {
      return { ok: false, reason: error?.message ?? "Save failed." };
    }
    return { ok: true, id: data.id, updatedAt: data.updated_at };
  }

  const { data, error } = await supabase
    .from("annotations")
    .insert({
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      floor_id: input.floorId ?? null,
      page_index: input.pageIndex,
      kind: "imported-edit",
      stroke: payload,
      client_id: randomUUID(),
    })
    .select("id, updated_at")
    .single();
  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Save failed." };
  }
  return { ok: true, id: data.id, updatedAt: data.updated_at };
}

export type ListImportedAnnotationEditsInput = {
  walkthroughId: string;
  floorId: string | null;
  pageIndex: number;
};

export type ListImportedAnnotationEditsResult =
  | { ok: true; edits: ImportedAnnotationEdit[] }
  | { ok: false; reason: string };

export async function listImportedAnnotationEditsAction(
  input: ListImportedAnnotationEditsInput,
): Promise<ListImportedAnnotationEditsResult> {
  await requireUser();
  const supabase = await createClient();

  const scopeErr = validateImportedEditScope(input);
  if (scopeErr) return { ok: false, reason: scopeErr };

  let query = supabase
    .from("annotations")
    .select("stroke")
    .eq("walkthrough_id", input.walkthroughId)
    .eq("kind", "imported-edit")
    .eq("page_index", input.pageIndex)
    .is("deleted_at", null);
  query =
    input.floorId === null
      ? query.is("floor_id", null)
      : query.eq("floor_id", input.floorId);

  const { data, error } = await query;
  if (error) return { ok: false, reason: error.message };

  const edits: ImportedAnnotationEdit[] = [];
  for (const row of data ?? []) {
    const edit = (row as { stroke: unknown }).stroke;
    // Rows are validated on write, but stay defensive against hand-edited
    // data — one malformed row must not blank the whole page's edits.
    if (validateImportedAnnotationEdit(edit) === null) {
      edits.push(edit as ImportedAnnotationEdit);
    }
  }
  return { ok: true, edits };
}
