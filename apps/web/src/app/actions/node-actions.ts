"use server";

import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import { assertSafeTipTapContentJsonString } from "@/lib/tiptap-content-security";
import { createClient } from "@/utils/supabase/server";

async function findActiveRecordingId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ownerId: string,
  walkthroughId: string,
): Promise<{ id: string; started_at: string } | null> {
  const { data } = await supabase
    .from("audio_recordings")
    .select("id,started_at")
    .eq("walkthrough_id", walkthroughId)
    .eq("owner_id", ownerId)
    .is("ended_at", null)
    .is("deleted_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return data ?? null;
}

export type CreateNodeInput = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  nodeTypeId?: string | null;
};
export type CreateNodeResult =
  | { ok: true; node: { id: string; title: string; pageIndex: number; xPct: number; yPct: number; floorId: string; walkthroughId: string; nodeTypeId: string | null; updatedAt: string; createdDuringRecordingId: string | null } }
  | { ok: false; reason: string };

export async function createNodeAction(input: CreateNodeInput): Promise<CreateNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // Validate
  if (!input.walkthroughId || !input.floorId) return { ok: false, reason: "Missing walkthrough or floor reference." };
  if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0) return { ok: false, reason: "Invalid page index." };
  if (!Number.isFinite(input.xPct) || input.xPct < 0 || input.xPct > 1) return { ok: false, reason: "Invalid x position." };
  if (!Number.isFinite(input.yPct) || input.yPct < 0 || input.yPct > 1) return { ok: false, reason: "Invalid y position." };

  if (input.nodeTypeId) {
    const { data: nodeType, error: nodeTypeErr } = await supabase
      .from("node_types")
      .select("id")
      .eq("id", input.nodeTypeId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (nodeTypeErr || !nodeType) {
      return { ok: false, reason: nodeTypeErr?.message ?? "Node type not found." };
    }
  }

  const { data, error } = await supabase.rpc("create_node_with_auto_name", {
    p_walkthrough_id: input.walkthroughId,
    p_floor_id: input.floorId,
    p_owner_id: user.id,
    p_client_id: randomUUID(),
    p_page_index: input.pageIndex,
    p_x_pct: input.xPct,
    p_y_pct: input.yPct,
    p_node_type_id: input.nodeTypeId ?? null,
  });
  if (error || !data || (Array.isArray(data) && data.length === 0)) {
    return { ok: false, reason: error?.message ?? "Create failed." };
  }
  const row = Array.isArray(data) ? data[0] : data;
  const activeRecording = await findActiveRecordingId(supabase, user.id, row.walkthrough_id);
  if (activeRecording) {
    await supabase
      .from("nodes")
      .update({ created_during_recording_id: activeRecording.id })
      .eq("id", row.id)
      .eq("owner_id", user.id);
  }

  // No revalidatePath: a full RSC restream re-mounts the asset-canvas / PDF
  // page wrappers, which can change wrapper dimensions by a pixel or two and
  // visually shift every percentage-positioned pin (the "nodes settle two
  // positions after first place + mouse move" report). PinLayer carries the
  // new node in optimistic client state until the user reloads. Matches the
  // updateNodeAction / upsertNodeNotesAction pattern.
  return {
    ok: true,
    node: {
      id: row.id,
      title: row.title,
      pageIndex: row.page_index,
      xPct: Number(row.x_pct),
      yPct: Number(row.y_pct),
      floorId: row.floor_id,
      walkthroughId: row.walkthrough_id,
      nodeTypeId: row.node_type_id ?? null,
      updatedAt: row.updated_at,
      createdDuringRecordingId: activeRecording?.id ?? null,
    },
  };
}

export type UpdateNodeInput = {
  nodeId: string;
  title?: string;
  pageIndex?: number;
  xPct?: number;
  yPct?: number;
  floorId?: string;
  nodeTypeId?: string | null;
};
export type UpdateNodeResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export async function updateNodeAction(input: UpdateNodeInput): Promise<UpdateNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const patch: Record<string, unknown> = {};
  if (typeof input.title === "string") {
    const t = input.title.trim();
    if (t.length > 200) return { ok: false, reason: "Title too long (max 200)." };
    patch.title = t.length === 0 ? "Untitled node" : t;
  }
  if (input.pageIndex !== undefined) {
    if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0) return { ok: false, reason: "Invalid page index." };
    patch.page_index = input.pageIndex;
  }
  if (input.xPct !== undefined) {
    if (!Number.isFinite(input.xPct) || input.xPct < 0 || input.xPct > 1) return { ok: false, reason: "Invalid x." };
    patch.x_pct = input.xPct;
  }
  if (input.yPct !== undefined) {
    if (!Number.isFinite(input.yPct) || input.yPct < 0 || input.yPct > 1) return { ok: false, reason: "Invalid y." };
    patch.y_pct = input.yPct;
  }
  if (input.floorId) patch.floor_id = input.floorId;
  if (input.nodeTypeId !== undefined) {
    if (input.nodeTypeId) {
      const { data: nodeType, error: nodeTypeErr } = await supabase
        .from("node_types")
        .select("id")
        .eq("id", input.nodeTypeId)
        .eq("owner_id", user.id)
        .is("deleted_at", null)
        .maybeSingle();
      if (nodeTypeErr || !nodeType) {
        return { ok: false, reason: nodeTypeErr?.message ?? "Node type not found." };
      }
    }
    patch.node_type_id = input.nodeTypeId || null;
  }
  if (Object.keys(patch).length === 0) return { ok: false, reason: "No fields to update." };

  const { data, error } = await supabase
    .from("nodes")
    .update(patch)
    .eq("id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .select("walkthrough_id, updated_at")
    .single();
  if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };

  // No revalidatePath here — pin moves and title edits are optimistic on the
  // client (Plan 04 inline-style mutation, Plan 05 popup-header local state).
  // Forcing a route revalidation on every drag end / blur causes the entire
  // viewer to re-stream, pdf-renderer to remount, and the pin layer's portal
  // targets to re-search — manifesting as the page "flashing" and pins
  // disappearing for a frame. Surfaced during Plan 03-09 manual verification.
  return { ok: true, updatedAt: data.updated_at };
}

export type DeleteNodeResult = { ok: true } | { ok: false; reason: string };

export async function deleteNodeAction(input: { nodeId: string }): Promise<DeleteNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // Look up the walkthroughId before delete (needed for revalidate + storage path).
  const { data: node, error: lookupErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id, owner_id")
    .eq("id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !node) return { ok: false, reason: lookupErr?.message ?? "Node not found." };

  const { data: mediaRows } = await supabase
    .from("media_assets")
    .select("storage_path")
    .eq("node_id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);

  // 1. Soft-delete the node row. FK ON DELETE CASCADE on the schema would HARD-delete dependents;
  //    we use soft-delete to match Phase 1 SyncableEntity convention. Set deleted_at on the node and
  //    on its dependents in one transaction-like sequence.
  const now = new Date().toISOString();
  const { error: nodeErr } = await supabase
    .from("nodes")
    .update({ deleted_at: now })
    .eq("id", input.nodeId)
    .eq("owner_id", user.id);
  if (nodeErr) return { ok: false, reason: nodeErr.message };

  // 2. Soft-delete dependent rows (notes / media_assets). FK CASCADE on hard delete would handle this,
  //    but soft delete is safer for offline-sync compatibility (Phase 5).
  await supabase.from("notes").update({ deleted_at: now }).eq("node_id", input.nodeId).eq("owner_id", user.id);
  await supabase.from("media_assets").update({ deleted_at: now }).eq("node_id", input.nodeId).eq("owner_id", user.id);
  // audio_ranges: link table — also soft-delete if it has deleted_at; otherwise leave alone (Phase 5 owns it).
  // (Schema: audio_ranges has node_id but no deleted_at column — left as-is per Phase 5 boundary.)

  // 3. Storage cleanup — remove exact DB-backed paths. The storage namespace
  // includes the owner id, so prefix guessing is easy to get wrong.
  const toRemove = ((mediaRows as Array<{ storage_path: string }> | null) ?? [])
    .map((row) => row.storage_path)
    .filter(Boolean);
  if (toRemove.length > 0) {
    const { error: rmErr } = await supabase.storage.from("walkthrough-assets").remove(toRemove);
    if (rmErr && process.env.NODE_ENV !== "production") {
      console.warn("[deleteNodeAction] storage cleanup partial failure", rmErr.message);
    }
  }

  // 03.5-09j: no revalidatePath — full RSC restream re-mounts the asset-canvas
  // and PDF page wrappers, which causes pins to visually shift (the same
  // failure mode Plan 03-09 fixed for create). The client dispatches
  // NODE_DELETED to mark the row as locally tombstoned.
  return { ok: true };
}

export type UpsertNodeNotesInput = {
  nodeId: string;
  text: string;     // TipTap JSON string per D-32
  inputKind?: "typed" | "stylus";
};
export type UpsertNodeNotesResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export async function upsertNodeNotesAction(input: UpsertNodeNotesInput): Promise<UpsertNodeNotesResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeId) return { ok: false, reason: "Missing node reference." };
  if (typeof input.text !== "string") return { ok: false, reason: "Notes must be a string." };
  if (input.text.length > 1_000_000) return { ok: false, reason: "Notes too large (max 1 MB)." };
  const contentSecurity = assertSafeTipTapContentJsonString(input.text);
  if (!contentSecurity.ok) return contentSecurity;

  // Resolve walkthroughId via node lookup (also enforces ownership).
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id")
    .eq("id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (nodeErr || !node) return { ok: false, reason: nodeErr?.message ?? "Node not found." };

  // Find existing per-pin notes row, or insert.
  const { data: existing } = await supabase
    .from("notes")
    .select("id")
    .eq("node_id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    const activeRecording = await findActiveRecordingId(supabase, user.id, node.walkthrough_id);
    const { data, error } = await supabase
      .from("notes")
      .update({
        text: input.text,
        input_kind: input.inputKind ?? "typed",
        ...(activeRecording ? { created_during_recording_id: activeRecording.id } : {}),
      })
      .eq("id", existing.id)
      .eq("owner_id", user.id)
      .select("updated_at")
      .single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — notes UI is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const activeRecording = await findActiveRecordingId(supabase, user.id, node.walkthrough_id);
    const { data, error } = await supabase
      .from("notes")
      .insert({
        owner_id: user.id,
        walkthrough_id: node.walkthrough_id,
        floor_id: null,
        node_id: input.nodeId,
        client_id: randomUUID(),
        input_kind: input.inputKind ?? "typed",
        text: input.text,
        created_during_recording_id: activeRecording?.id ?? null,
      })
      .select("updated_at")
      .single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — notes UI is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  }
}

export type UpsertWalkthroughNotesInput = {
  walkthroughId: string;
  text: string;
};
export type UpsertWalkthroughNotesResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export async function upsertWalkthroughNotesAction(input: UpsertWalkthroughNotesInput): Promise<UpsertWalkthroughNotesResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId) return { ok: false, reason: "Missing walkthrough reference." };
  if (typeof input.text !== "string") return { ok: false, reason: "Notes must be a string." };
  if (input.text.length > 1_000_000) return { ok: false, reason: "Notes too large (max 1 MB)." };
  const contentSecurity = assertSafeTipTapContentJsonString(input.text);
  if (!contentSecurity.ok) return contentSecurity;

  const { data: wt, error: wtErr } = await supabase
    .from("walkthroughs").select("id").eq("id", input.walkthroughId).eq("owner_id", user.id).is("deleted_at", null).single();
  if (wtErr || !wt) return { ok: false, reason: wtErr?.message ?? "Walkthrough not found." };

  const { data: existing } = await supabase
    .from("notes").select("id")
    .eq("walkthrough_id", input.walkthroughId).eq("owner_id", user.id)
    .is("node_id", null).is("floor_id", null).is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    const activeRecording = await findActiveRecordingId(supabase, user.id, input.walkthroughId);
    const { data, error } = await supabase
      .from("notes").update({
        text: input.text,
        input_kind: "typed",
        ...(activeRecording ? { created_during_recording_id: activeRecording.id } : {}),
      })
      .eq("id", existing.id).eq("owner_id", user.id)
      .select("updated_at").single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — walkthrough-notes drawer is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const activeRecording = await findActiveRecordingId(supabase, user.id, input.walkthroughId);
    const { data, error } = await supabase
      .from("notes").insert({
        owner_id: user.id, walkthrough_id: input.walkthroughId,
        floor_id: null, node_id: null, client_id: randomUUID(),
        input_kind: "typed", text: input.text,
        created_during_recording_id: activeRecording?.id ?? null,
      })
      .select("updated_at").single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — walkthrough-notes drawer is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  }
}
