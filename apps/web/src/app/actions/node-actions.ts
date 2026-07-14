"use server";

import { randomUUID } from "node:crypto";
import { findActiveWalkthroughRecording } from "@/lib/active-recording";
import { requireUser } from "@/lib/auth";
import { assertSafeTipTapContentJsonString } from "@/lib/tiptap-content-security";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";

export type CreateNodeInput = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  nodeTypeId?: string | null;
};
export type CreateNodeResult =
  | {
      ok: true;
      node: {
        id: string;
        title: string;
        pageIndex: number;
        xPct: number;
        yPct: number;
        floorId: string;
        walkthroughId: string;
        nodeTypeId: string | null;
        updatedAt: string;
        createdDuringRecordingId: string | null;
      };
    }
  | { ok: false; reason: string };

export async function createNodeAction(
  input: CreateNodeInput,
): Promise<CreateNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // Validate
  if (!input.walkthroughId || !input.floorId)
    return { ok: false, reason: "Missing walkthrough or floor reference." };
  if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0)
    return { ok: false, reason: "Invalid page index." };
  if (!Number.isFinite(input.xPct) || input.xPct < 0 || input.xPct > 1)
    return { ok: false, reason: "Invalid x position." };
  if (!Number.isFinite(input.yPct) || input.yPct < 0 || input.yPct > 1)
    return { ok: false, reason: "Invalid y position." };

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  const { data: floor, error: floorError } = await supabase
    .from("floors")
    .select("id")
    .eq("id", input.floorId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (floorError || !floor) return { ok: false, reason: "Floor not found." };

  if (input.nodeTypeId) {
    const { data: nodeType, error: nodeTypeErr } = await supabase
      .from("node_types")
      .select("id,walkthrough_id")
      .eq("id", input.nodeTypeId)
      .is("deleted_at", null)
      .maybeSingle();
    if (
      nodeTypeErr ||
      !nodeType ||
      (nodeType.walkthrough_id !== null &&
        nodeType.walkthrough_id !== access.walkthroughId)
    ) {
      return { ok: false, reason: "Node type not found." };
    }
  }

  const { data, error } = await supabase.rpc("create_node_with_auto_name", {
    p_walkthrough_id: access.walkthroughId,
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
  const activeRecording = await findActiveWalkthroughRecording(
    supabase,
    row.walkthrough_id,
  );
  if (activeRecording) {
    await supabase
      .from("nodes")
      .update({ created_during_recording_id: activeRecording.id })
      .eq("id", row.id)
      .eq("walkthrough_id", access.walkthroughId);
  }

  // PinLayer keeps the new node in local state; remounting the PDF wrappers can
  // change their measured dimensions and visibly shift percentage-based pins.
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
  { ok: true; updatedAt: string } | { ok: false; reason: string };

export async function updateNodeAction(
  input: UpdateNodeInput,
): Promise<UpdateNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: existingNode, error: lookupError } = await supabase
    .from("nodes")
    .select("walkthrough_id")
    .eq("id", input.nodeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupError || !existingNode) {
    return { ok: false, reason: "Node not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: existingNode.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Node not found." };

  const patch: Record<string, unknown> = {};
  if (typeof input.title === "string") {
    const t = input.title.trim();
    if (t.length > 200)
      return { ok: false, reason: "Title too long (max 200)." };
    patch.title = t.length === 0 ? "Untitled node" : t;
  }
  if (input.pageIndex !== undefined) {
    if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0)
      return { ok: false, reason: "Invalid page index." };
    patch.page_index = input.pageIndex;
  }
  if (input.xPct !== undefined) {
    if (!Number.isFinite(input.xPct) || input.xPct < 0 || input.xPct > 1)
      return { ok: false, reason: "Invalid x." };
    patch.x_pct = input.xPct;
  }
  if (input.yPct !== undefined) {
    if (!Number.isFinite(input.yPct) || input.yPct < 0 || input.yPct > 1)
      return { ok: false, reason: "Invalid y." };
    patch.y_pct = input.yPct;
  }
  if (input.floorId) {
    const { data: floor, error: floorError } = await supabase
      .from("floors")
      .select("id")
      .eq("id", input.floorId)
      .eq("walkthrough_id", access.walkthroughId)
      .is("deleted_at", null)
      .maybeSingle();
    if (floorError || !floor) return { ok: false, reason: "Floor not found." };
    patch.floor_id = input.floorId;
  }
  if (input.nodeTypeId !== undefined) {
    if (input.nodeTypeId) {
      const { data: nodeType, error: nodeTypeErr } = await supabase
        .from("node_types")
        .select("id,walkthrough_id")
        .eq("id", input.nodeTypeId)
        .is("deleted_at", null)
        .maybeSingle();
      if (
        nodeTypeErr ||
        !nodeType ||
        (nodeType.walkthrough_id !== null &&
          nodeType.walkthrough_id !== access.walkthroughId)
      ) {
        return { ok: false, reason: "Node type not found." };
      }
    }
    patch.node_type_id = input.nodeTypeId || null;
  }
  if (Object.keys(patch).length === 0)
    return { ok: false, reason: "No fields to update." };

  const { data, error } = await supabase
    .from("nodes")
    .update(patch)
    .eq("id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .select("walkthrough_id, updated_at")
    .single();
  if (error || !data)
    return { ok: false, reason: error?.message ?? "Save failed." };

  // Pin moves and titles update optimistically. Route revalidation would
  // remount the PDF renderer and briefly invalidate pin portal targets.
  return { ok: true, updatedAt: data.updated_at };
}

export type DeleteNodeResult = { ok: true } | { ok: false; reason: string };

export async function deleteNodeAction(input: {
  nodeId: string;
}): Promise<DeleteNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // Resolve the canonical parent before mutating rows or Storage objects.
  const { data: node, error: lookupErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id")
    .eq("id", input.nodeId)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !node) return { ok: false, reason: "Node not found." };

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: node.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Node not found." };

  const { data: mediaRows } = await supabase
    .from("media_assets")
    .select("storage_path")
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null);

  // Keep node and dependent tombstones for offline replay identity.
  const now = new Date().toISOString();
  const { error: nodeErr } = await supabase
    .from("nodes")
    .update({ deleted_at: now })
    .eq("id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId);
  if (nodeErr) return { ok: false, reason: nodeErr.message };

  // Hard FK cascades would discard dependent offline-replay identity.
  await supabase
    .from("notes")
    .update({ deleted_at: now })
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId);
  await supabase
    .from("media_assets")
    .update({ deleted_at: now })
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId);
  await supabase
    .from("audio_ranges")
    .update({ deleted_at: now })
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId);

  // Remove exact DB-backed paths. Collaborator deletion
  // is authorized from the referenced walkthrough, not the path creator.
  const toRemove = ((mediaRows as Array<{ storage_path: string }> | null) ?? [])
    .map((row) => row.storage_path)
    .filter(Boolean);
  if (toRemove.length > 0) {
    const { error: rmErr } = await supabase.storage
      .from("walkthrough-assets")
      .remove(toRemove);
    if (rmErr && process.env.NODE_ENV !== "production") {
      console.warn(
        "[deleteNodeAction] storage cleanup partial failure",
        rmErr.message,
      );
    }
  }

  // Client state applies the tombstone without remounting PDF wrappers.
  return { ok: true };
}

export type UpsertNodeNotesInput = {
  nodeId: string;
  text: string;
  inputKind?: "typed" | "stylus";
};
export type UpsertNodeNotesResult =
  { ok: true; updatedAt: string } | { ok: false; reason: string };

export async function upsertNodeNotesAction(
  input: UpsertNodeNotesInput,
): Promise<UpsertNodeNotesResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeId) return { ok: false, reason: "Missing node reference." };
  if (typeof input.text !== "string")
    return { ok: false, reason: "Notes must be a string." };
  if (input.text.length > 1_000_000)
    return { ok: false, reason: "Notes too large (max 1 MB)." };
  const contentSecurity = assertSafeTipTapContentJsonString(input.text);
  if (!contentSecurity.ok) return contentSecurity;

  // Resolve the canonical parent before applying collaborator permissions.
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id")
    .eq("id", input.nodeId)
    .is("deleted_at", null)
    .single();
  if (nodeErr || !node) return { ok: false, reason: "Node not found." };

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: node.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Node not found." };

  // Find existing per-pin notes row, or insert.
  const { data: existing } = await supabase
    .from("notes")
    .select("id")
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const activeRecording = await findActiveWalkthroughRecording(
      supabase,
      access.walkthroughId,
    );
    const { data, error } = await supabase
      .from("notes")
      .update({
        text: input.text,
        input_kind: input.inputKind ?? "typed",
        ...(activeRecording
          ? { created_during_recording_id: activeRecording.id }
          : {}),
      })
      .eq("id", existing.id)
      .eq("walkthrough_id", access.walkthroughId)
      .select("updated_at")
      .single();
    if (error || !data)
      return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — notes UI is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const activeRecording = await findActiveWalkthroughRecording(
      supabase,
      access.walkthroughId,
    );
    const { data, error } = await supabase
      .from("notes")
      .insert({
        owner_id: user.id,
        organization_id: access.organizationId,
        walkthrough_id: access.walkthroughId,
        floor_id: null,
        node_id: input.nodeId,
        client_id: randomUUID(),
        input_kind: input.inputKind ?? "typed",
        text: input.text,
        created_during_recording_id: activeRecording?.id ?? null,
      })
      .select("updated_at")
      .single();
    if (error || !data)
      return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — notes UI is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  }
}

export type UpsertWalkthroughNotesInput = {
  walkthroughId: string;
  text: string;
};
export type UpsertWalkthroughNotesResult =
  { ok: true; updatedAt: string } | { ok: false; reason: string };

export async function upsertWalkthroughNotesAction(
  input: UpsertWalkthroughNotesInput,
): Promise<UpsertWalkthroughNotesResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId)
    return { ok: false, reason: "Missing walkthrough reference." };
  if (typeof input.text !== "string")
    return { ok: false, reason: "Notes must be a string." };
  if (input.text.length > 1_000_000)
    return { ok: false, reason: "Notes too large (max 1 MB)." };
  const contentSecurity = assertSafeTipTapContentJsonString(input.text);
  if (!contentSecurity.ok) return contentSecurity;

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  const { data: existing } = await supabase
    .from("notes")
    .select("id")
    .eq("walkthrough_id", access.walkthroughId)
    .is("node_id", null)
    .is("floor_id", null)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const activeRecording = await findActiveWalkthroughRecording(
      supabase,
      access.walkthroughId,
    );
    const { data, error } = await supabase
      .from("notes")
      .update({
        text: input.text,
        input_kind: "typed",
        ...(activeRecording
          ? { created_during_recording_id: activeRecording.id }
          : {}),
      })
      .eq("id", existing.id)
      .eq("walkthrough_id", access.walkthroughId)
      .select("updated_at")
      .single();
    if (error || !data)
      return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — walkthrough-notes drawer is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const activeRecording = await findActiveWalkthroughRecording(
      supabase,
      access.walkthroughId,
    );
    const { data, error } = await supabase
      .from("notes")
      .insert({
        owner_id: user.id,
        organization_id: access.organizationId,
        walkthrough_id: access.walkthroughId,
        floor_id: null,
        node_id: null,
        client_id: randomUUID(),
        input_kind: "typed",
        text: input.text,
        created_during_recording_id: activeRecording?.id ?? null,
      })
      .select("updated_at")
      .single();
    if (error || !data)
      return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — walkthrough-notes drawer is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  }
}
