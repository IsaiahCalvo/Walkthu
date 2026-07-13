"use server";

import { randomUUID } from "node:crypto";
import { assertSafeTipTapContentJsonString } from "@/lib/tiptap-content-security";
import {
  resolveWalkthroughAccess,
  type WalkthroughAccess,
} from "@/lib/walkthrough-access";
import { createClient } from "@/utils/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

async function resolveWritableWalkthrough(
  supabase: SupabaseClient,
  walkthroughId: string,
): Promise<WalkthroughAccess | null> {
  try {
    const access = await resolveWalkthroughAccess({ supabase, walkthroughId });
    return access?.canWrite ? access : null;
  } catch {
    return null;
  }
}

async function resolveWritableNode(
  supabase: SupabaseClient,
  nodeId: string,
): Promise<
  | {
      access: WalkthroughAccess;
      ownerId: string;
    }
  | null
> {
  const { data: node, error } = await supabase
    .from("nodes")
    .select("id,walkthrough_id,owner_id")
    .eq("id", nodeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error || !node) return null;

  const access = await resolveWritableWalkthrough(
    supabase,
    node.walkthrough_id,
  );
  if (!access || access.walkthroughId !== node.walkthrough_id) return null;

  return { access, ownerId: node.owner_id };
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

async function nodeTypeCanBeApplied(
  supabase: SupabaseClient,
  nodeTypeId: string,
  access: WalkthroughAccess,
): Promise<boolean> {
  const { data: nodeType, error } = await supabase
    .from("node_types")
    .select("id,owner_id,organization_id,walkthrough_id")
    .eq("id", nodeTypeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error || !nodeType) return false;

  const belongsToCanonicalTenant = access.organizationId
    ? nodeType.organization_id === access.organizationId
    : nodeType.organization_id === null &&
      nodeType.owner_id === access.actorId;
  const appliesToWalkthrough =
    nodeType.walkthrough_id === null ||
    nodeType.walkthrough_id === access.walkthroughId;

  return belongsToCanonicalTenant && appliesToWalkthrough;
}

async function findActiveRecordingId(
  supabase: SupabaseClient,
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
  // Validate
  if (!input.walkthroughId || !input.floorId) return { ok: false, reason: "Missing walkthrough or floor reference." };
  if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0) return { ok: false, reason: "Invalid page index." };
  if (!Number.isFinite(input.xPct) || input.xPct < 0 || input.xPct > 1) return { ok: false, reason: "Invalid x position." };
  if (!Number.isFinite(input.yPct) || input.yPct < 0 || input.yPct > 1) return { ok: false, reason: "Invalid y position." };

  const supabase = await createClient();
  const access = await resolveWritableWalkthrough(
    supabase,
    input.walkthroughId,
  );
  if (!access) return { ok: false, reason: "Walkthrough unavailable." };
  if (
    !(await floorBelongsToWalkthrough(
      supabase,
      input.floorId,
      access.walkthroughId,
    ))
  ) {
    return { ok: false, reason: "Floor not found." };
  }

  if (
    input.nodeTypeId &&
    !(await nodeTypeCanBeApplied(supabase, input.nodeTypeId, access))
  ) {
    return { ok: false, reason: "Node type not found." };
  }

  // KAL-187 rollout constraint: ship this action only with RPC/RLS hardening
  // that derives the actor and validates tenant, floor, and node type itself.
  const { data, error } = await supabase.rpc("create_node_with_auto_name", {
    p_walkthrough_id: input.walkthroughId,
    p_floor_id: input.floorId,
    p_owner_id: access.actorId,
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
  if (row.walkthrough_id !== access.walkthroughId) {
    return { ok: false, reason: "Create failed." };
  }
  const activeRecording = await findActiveRecordingId(
    supabase,
    access.actorId,
    access.walkthroughId,
  );
  if (activeRecording) {
    await supabase
      .from("nodes")
      .update({ created_during_recording_id: activeRecording.id })
      .eq("id", row.id)
      .eq("walkthrough_id", access.walkthroughId)
      .eq("owner_id", access.actorId);
  }

  // Revalidation remounts PDF wrappers and can visibly shift percentage-based
  // pins. The client keeps the new node in optimistic state until reload.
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
  if (input.floorId !== undefined) patch.floor_id = input.floorId;
  if (input.nodeTypeId !== undefined) patch.node_type_id = input.nodeTypeId || null;
  if (Object.keys(patch).length === 0) return { ok: false, reason: "No fields to update." };

  const supabase = await createClient();
  const resolved = await resolveWritableNode(supabase, input.nodeId);
  if (!resolved) return { ok: false, reason: "Node unavailable." };
  if (
    input.floorId !== undefined &&
    !(await floorBelongsToWalkthrough(
      supabase,
      input.floorId,
      resolved.access.walkthroughId,
    ))
  ) {
    return { ok: false, reason: "Floor not found." };
  }
  if (
    input.nodeTypeId &&
    !(await nodeTypeCanBeApplied(supabase, input.nodeTypeId, resolved.access))
  ) {
    return { ok: false, reason: "Node type not found." };
  }

  const { data, error } = await supabase
    .from("nodes")
    .update(patch)
    .eq("id", input.nodeId)
    .eq("walkthrough_id", resolved.access.walkthroughId)
    .is("deleted_at", null)
    .select("updated_at")
    .single();
  if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };

  // Pin moves and title edits are optimistic. Revalidation here would remount
  // the PDF renderer and pin portals, producing a visible flash.
  return { ok: true, updatedAt: data.updated_at };
}

export type DeleteNodeResult = { ok: true } | { ok: false; reason: string };

export async function deleteNodeAction(input: { nodeId: string }): Promise<DeleteNodeResult> {
  const supabase = await createClient();
  const resolved = await resolveWritableNode(supabase, input.nodeId);
  if (!resolved) return { ok: false, reason: "Node unavailable." };
  if (resolved.ownerId !== resolved.access.actorId) {
    return { ok: false, reason: "Node deletion unavailable." };
  }

  // Cross-author deletion stays disabled until the RLS/Storage lane can
  // tombstone all dependent rows and remove their exact paths transactionally.
  const { data: noteRows, error: noteLookupError } = await supabase
    .from("notes")
    .select("owner_id")
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", resolved.access.walkthroughId)
    .is("deleted_at", null);
  const { data: mediaRows, error: mediaLookupError } = await supabase
    .from("media_assets")
    .select("owner_id,storage_path")
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", resolved.access.walkthroughId)
    .is("deleted_at", null);
  if (noteLookupError || mediaLookupError) {
    return { ok: false, reason: "Node deletion unavailable." };
  }

  const hasCrossAuthorRows = [
    ...((noteRows as Array<{ owner_id: string }> | null) ?? []),
    ...((mediaRows as Array<{ owner_id: string; storage_path: string }> | null) ?? []),
  ].some((row) => row.owner_id !== resolved.access.actorId);
  if (hasCrossAuthorRows) {
    return { ok: false, reason: "Node deletion unavailable." };
  }

  // Soft-delete actor-owned rows so offline clients receive tombstones.
  const now = new Date().toISOString();
  const { data: deletedNode, error: nodeError } = await supabase
    .from("nodes")
    .update({ deleted_at: now })
    .eq("id", input.nodeId)
    .eq("walkthrough_id", resolved.access.walkthroughId)
    .eq("owner_id", resolved.access.actorId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (nodeError || !deletedNode) {
    return { ok: false, reason: "Delete failed." };
  }

  const { error: noteDeleteError } = await supabase
    .from("notes")
    .update({ deleted_at: now })
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", resolved.access.walkthroughId)
    .eq("owner_id", resolved.access.actorId)
    .is("deleted_at", null)
    .select("id");
  if (noteDeleteError) return { ok: false, reason: "Delete failed." };

  const { error: mediaDeleteError } = await supabase
    .from("media_assets")
    .update({ deleted_at: now })
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", resolved.access.walkthroughId)
    .eq("owner_id", resolved.access.actorId)
    .is("deleted_at", null)
    .select("id");
  if (mediaDeleteError) return { ok: false, reason: "Delete failed." };

  // Remove exact DB-backed paths; prefix-derived cleanup is not safe.
  const toRemove = ((mediaRows as Array<{ owner_id: string; storage_path: string }> | null) ?? [])
    .map((row) => row.storage_path)
    .filter(Boolean);
  if (toRemove.length > 0) {
    const { error: rmErr } = await supabase.storage.from("walkthrough-assets").remove(toRemove);
    if (rmErr) return { ok: false, reason: "Delete failed." };
  }

  // The client applies the tombstone optimistically; revalidation would remount
  // the PDF wrapper and visibly shift percentage-based pins.
  return { ok: true };
}

export type UpsertNodeNotesInput = {
  nodeId: string;
  text: string; // TipTap JSON payload
  inputKind?: "typed" | "stylus";
};
export type UpsertNodeNotesResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export async function upsertNodeNotesAction(input: UpsertNodeNotesInput): Promise<UpsertNodeNotesResult> {
  if (!input.nodeId) return { ok: false, reason: "Missing node reference." };
  if (typeof input.text !== "string") return { ok: false, reason: "Notes must be a string." };
  if (input.text.length > 1_000_000) return { ok: false, reason: "Notes too large (max 1 MB)." };
  const contentSecurity = assertSafeTipTapContentJsonString(input.text);
  if (!contentSecurity.ok) return contentSecurity;

  const supabase = await createClient();
  const resolved = await resolveWritableNode(supabase, input.nodeId);
  if (!resolved) return { ok: false, reason: "Node unavailable." };

  // Find existing per-pin notes row, or insert.
  const { data: existing, error: existingError } = await supabase
    .from("notes")
    .select("id")
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", resolved.access.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (existingError) return { ok: false, reason: "Note unavailable." };

  if (existing) {
    const activeRecording = await findActiveRecordingId(
      supabase,
      resolved.access.actorId,
      resolved.access.walkthroughId,
    );
    const { data, error } = await supabase
      .from("notes")
      .update({
        text: input.text,
        input_kind: input.inputKind ?? "typed",
        ...(activeRecording ? { created_during_recording_id: activeRecording.id } : {}),
      })
      .eq("id", existing.id)
      .eq("node_id", input.nodeId)
      .eq("walkthrough_id", resolved.access.walkthroughId)
      .is("deleted_at", null)
      .select("updated_at")
      .single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — notes UI is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const activeRecording = await findActiveRecordingId(
      supabase,
      resolved.access.actorId,
      resolved.access.walkthroughId,
    );
    const { data, error } = await supabase
      .from("notes")
      .insert({
        owner_id: resolved.access.actorId,
        organization_id: resolved.access.organizationId,
        walkthrough_id: resolved.access.walkthroughId,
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
  if (!input.walkthroughId) return { ok: false, reason: "Missing walkthrough reference." };
  if (typeof input.text !== "string") return { ok: false, reason: "Notes must be a string." };
  if (input.text.length > 1_000_000) return { ok: false, reason: "Notes too large (max 1 MB)." };
  const contentSecurity = assertSafeTipTapContentJsonString(input.text);
  if (!contentSecurity.ok) return contentSecurity;

  const supabase = await createClient();
  const access = await resolveWritableWalkthrough(
    supabase,
    input.walkthroughId,
  );
  if (!access) return { ok: false, reason: "Walkthrough unavailable." };

  const { data: existing, error: existingError } = await supabase
    .from("notes").select("id")
    .eq("walkthrough_id", access.walkthroughId)
    .is("node_id", null).is("floor_id", null).is("deleted_at", null)
    .maybeSingle();
  if (existingError) return { ok: false, reason: "Note unavailable." };

  if (existing) {
    const activeRecording = await findActiveRecordingId(
      supabase,
      access.actorId,
      access.walkthroughId,
    );
    const { data, error } = await supabase
      .from("notes").update({
        text: input.text,
        input_kind: "typed",
        ...(activeRecording ? { created_during_recording_id: activeRecording.id } : {}),
      })
      .eq("id", existing.id)
      .eq("walkthrough_id", access.walkthroughId)
      .is("node_id", null)
      .is("floor_id", null)
      .is("deleted_at", null)
      .select("updated_at").single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — walkthrough-notes drawer is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const activeRecording = await findActiveRecordingId(
      supabase,
      access.actorId,
      access.walkthroughId,
    );
    const { data, error } = await supabase
      .from("notes").insert({
        owner_id: access.actorId,
        organization_id: access.organizationId,
        walkthrough_id: access.walkthroughId,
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
