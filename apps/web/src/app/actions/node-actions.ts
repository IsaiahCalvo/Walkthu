"use server";

import { randomUUID } from "node:crypto";
import { NODE_LOCATION_MAX, normalizeSuiteText } from "@walkthrough/shared";
import { findActiveWalkthroughRecording } from "@/lib/active-recording";
import { saveNodeDrop, type NodeDrop } from "@/lib/node-drop";
import {
  NODE_CHANGED_SINCE_DELETE_REASON,
  NODE_MOVED_ELSEWHERE_REASON,
  NODE_RENAMED_ELSEWHERE_REASON,
  nodeMovedSince,
  savedNodeTitle,
  type NodeBefore,
  type NodePlace,
} from "@/lib/node-change-conflict";
import { requireUser } from "@/lib/auth";
import { isRevisionConflictCode } from "@/lib/postgres-conflict";
import { throwOnServerTrouble } from "@/lib/server-trouble";
import { assertSafeTipTapContentJsonString } from "@/lib/tiptap-content-security";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { isWalkOwnersCategory } from "@/lib/walkthrough-read-model/owner-categories";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@/utils/supabase/server";
import { dbErrorReason } from "@/lib/db-error-reason";

/** Shown when the database refuses for a reason only we can read. */
const NODE_SAVE_FAILED = "Couldn’t save the Node. Try again.";

export type CreateNodeInput = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  nodeTypeId?: string | null;
  /**
   * The placing device's own id for this Node (KAL-687). A Node placed with no
   * connection is sent again later; sending the same id returns the Node the
   * first send made instead of making a second one.
   */
  clientId?: string;
  /**
   * A job file made before this Node reached the server names it by its client
   * id. That id becomes its shared id, so Plot and Survey know it as the same
   * device when the walk is sent again.
   */
  sharedIdIsOut?: boolean;
} & NodeDrop;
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
        /** Where in that recording it was dropped, when the device knew. */
        droppedAtMs?: number | null;
        // Left out when they could not be read back; see the select below.
      } & Partial<NodeSuiteFields>;
    }
  | { ok: false; reason: string };

/**
 * The database copies the page's Building, Wing and Floor onto a new Node as it
 * is saved (KAL-587). The placing device keeps this Node in local state, so it
 * needs those values back, or its pop-up says the page has none until a reload.
 */
type NodeSuiteFields = {
  suiteDeviceId: string | null;
  building: string | null;
  wing: string | null;
  floorLabel: string | null;
  location: string | null;
};

const NODE_SUITE_COLUMNS = "suite_device_id,building,wing,floor_label,location";

type NodeSuiteRow = {
  suite_device_id?: string | null;
  building?: string | null;
  wing?: string | null;
  floor_label?: string | null;
  location?: string | null;
};

function nodeSuiteFields(row: NodeSuiteRow | null | undefined): NodeSuiteFields {
  return {
    suiteDeviceId: row?.suite_device_id ?? null,
    building: row?.building ?? null,
    wing: row?.wing ?? null,
    floorLabel: row?.floor_label ?? null,
    location: row?.location ?? null,
  };
}

const CLIENT_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The Node an earlier send made for this client id. One deleted since is a
 * refusal: sending it again must not bring it back as a new Node (#1159).
 */
async function findNodeByClientId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  walkthroughId: string,
  clientId: string,
): Promise<CreateNodeResult | null> {
  const { data, error } = await supabase
    .from("nodes")
    .select(`id,title,page_index,x_pct,y_pct,floor_id,walkthrough_id,node_type_id,updated_at,created_during_recording_id,deleted_at,${NODE_SUITE_COLUMNS}`)
    .eq("walkthrough_id", walkthroughId)
    .eq("client_id", clientId)
    .order("deleted_at", { ascending: false, nullsFirst: true })
    .limit(1)
    .maybeSingle();
  throwOnServerTrouble(error);
  if (error) return { ok: false, reason: dbErrorReason(error, NODE_SAVE_FAILED) };
  if (!data) return null;
  if (data.deleted_at) return { ok: false, reason: "This Node was deleted." };
  return {
    ok: true,
    node: {
      id: data.id,
      title: data.title,
      pageIndex: data.page_index,
      xPct: Number(data.x_pct),
      yPct: Number(data.y_pct),
      floorId: data.floor_id,
      walkthroughId: data.walkthrough_id,
      nodeTypeId: data.node_type_id ?? null,
      updatedAt: data.updated_at,
      createdDuringRecordingId: data.created_during_recording_id ?? null,
      ...nodeSuiteFields(data),
    },
  };
}

export async function createNodeAction(
  input: CreateNodeInput,
): Promise<CreateNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // Validate
  if (!input.walkthroughId || !input.floorId)
    return { ok: false, reason: "Missing walkthrough or plan reference." };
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
    failOnTrouble: true,
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  const clientId = input.clientId?.trim() || null;
  if (clientId !== null && !CLIENT_ID_PATTERN.test(clientId))
    return { ok: false, reason: "Invalid client id." };
  if (clientId !== null) {
    const earlier = await findNodeByClientId(supabase, access.walkthroughId, clientId);
    if (earlier) return earlier;
  }

  const { data: floor, error: floorError } = await supabase
    .from("floors")
    .select("id")
    .eq("id", input.floorId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  throwOnServerTrouble(floorError);
  if (floorError || !floor) return { ok: false, reason: "Plan not found." };

  if (input.nodeTypeId) {
    const { data: nodeType, error: nodeTypeErr } = await supabase
      .from("node_types")
      .select("id,walkthrough_id")
      .eq("id", input.nodeTypeId)
      .is("deleted_at", null)
      .maybeSingle();
    throwOnServerTrouble(nodeTypeErr);
    if (
      nodeTypeErr ||
      (nodeType
        ? nodeType.walkthrough_id !== null && nodeType.walkthrough_id !== access.walkthroughId
        : !(await isWalkOwnersCategory(access.walkthroughId, input.nodeTypeId)))
    ) {
      return { ok: false, reason: "Category not found." };
    }
  }

  const nodeClientId = clientId ?? randomUUID();
  const create = (nodeTypeId: string | null) =>
    supabase.rpc("create_node_with_auto_name", {
      p_walkthrough_id: access.walkthroughId,
      p_floor_id: input.floorId,
      p_owner_id: user.id,
      p_client_id: nodeClientId,
      p_page_index: input.pageIndex,
      p_x_pct: input.xPct,
      p_y_pct: input.yPct,
      p_node_type_id: nodeTypeId,
    });
  // The database gives a Node with a Category its shared id at once, for good.
  const sharedId = input.sharedIdIsOut && clientId && UUID_PATTERN.test(clientId) ? clientId : null;
  let { data, error } = await create(sharedId ? null : input.nodeTypeId ?? null);
  // The database function takes only the placer's own Categories, or the
  // Company's. Someone else's was checked above, so the Node is made without
  // it and gets it right after: a refusal here would take the Node off the
  // plan (KAL-1005).
  const categoryAfter = Boolean(input.nodeTypeId) && /node type not found/i.test(error?.message ?? "");
  if (categoryAfter) ({ data, error } = await create(null));
  if (error?.code === "23505" && clientId !== null) {
    // Another send of this Node saved first.
    const earlier = await findNodeByClientId(supabase, access.walkthroughId, clientId);
    if (earlier) return earlier;
  }
  throwOnServerTrouble(error);
  if (error || !data || (Array.isArray(data) && data.length === 0)) {
    return { ok: false, reason: dbErrorReason(error, NODE_SAVE_FAILED) };
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (categoryAfter || sharedId) {
    const { data: withCategory } = await supabase
      .from("nodes")
      .update({
        ...(input.nodeTypeId ? { node_type_id: input.nodeTypeId } : {}),
        ...(sharedId ? { suite_device_id: sharedId } : {}),
      })
      .eq("id", row.id)
      .eq("walkthrough_id", access.walkthroughId)
      .select("node_type_id,updated_at")
      .maybeSingle();
    // Refused after all: the Node stays, shown with no Category.
    if (withCategory) Object.assign(row, withCategory);
  }
  const drop = await saveNodeDrop({
    supabase,
    userId: user.id,
    walkthroughId: access.walkthroughId,
    nodeId: row.id,
    drop: input,
  });

  // Best effort: the Node is saved, and a reload shows the values anyway.
  let suiteRow: NodeSuiteRow | null = null;
  try {
    const { data } = await supabase
      .from("nodes")
      .select(NODE_SUITE_COLUMNS)
      .eq("id", row.id)
      .eq("walkthrough_id", access.walkthroughId)
      .maybeSingle();
    suiteRow = (data as NodeSuiteRow | null) ?? null;
  } catch {
    suiteRow = null;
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
      createdDuringRecordingId: drop.recordingId,
      droppedAtMs: drop.droppedAtMs,
      // Unread values are left out, not sent as empty: the placing device
      // keeps the page's values it already showed (#362).
      ...(suiteRow ? nodeSuiteFields(suiteRow) : {}),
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
  /** Room or area (KAL-587). Blank clears it. */
  location?: string | null;
  /**
   * Where this device last saw the Node (#610). Sent with a move kept
   * offline: when the Node is no longer there, it was moved on another
   * device meanwhile, and the move is refused instead of replacing that.
   * `title` is the Tag this device was editing: someone else's newer Tag is
   * kept the same way (#1026).
   */
  expected?: NodeBefore;
};

export type UpdateNodeResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string; movedTo?: Required<NodePlace>; renamedTo?: string };

export async function updateNodeAction(
  input: UpdateNodeInput,
): Promise<UpdateNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: existingNode, error: lookupError } = await supabase
    .from("nodes")
    .select("walkthrough_id, title, page_index, x_pct, y_pct, floor_id")
    .eq("id", input.nodeId)
    .is("deleted_at", null)
    .maybeSingle();
  throwOnServerTrouble(lookupError);
  if (lookupError || !existingNode) {
    return { ok: false, reason: "Node not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: existingNode.walkthrough_id,
    permission: "write",
    failOnTrouble: true,
  });
  if (!access) return { ok: false, reason: "Node not found." };
  if (input.expected) {
    const current = existingNode;
    // Already where this move puts it: an earlier send landed and only its
    // answer was lost.
    if (nodeMovedSince(input.expected, current) && nodeMovedSince(input, current)) {
      return {
        ok: false,
        reason: NODE_MOVED_ELSEWHERE_REASON,
        movedTo: {
          pageIndex: current.page_index,
          xPct: Number(current.x_pct),
          yPct: Number(current.y_pct),
          floorId: current.floor_id,
        },
      };
    }
    if (input.expected.title !== undefined && input.title !== undefined) {
      const title = savedNodeTitle(current.title);
      // Already this Tag: an earlier send landed, or both typed the same.
      if (title !== savedNodeTitle(input.expected.title) && title !== savedNodeTitle(input.title)) {
        return { ok: false, reason: NODE_RENAMED_ELSEWHERE_REASON, renamedTo: title };
      }
    }
  }

  const patch: Record<string, unknown> = {};
  if (typeof input.title === "string") {
    const t = input.title.trim();
    if (t.length > 200)
      return { ok: false, reason: "Title too long (max 200)." };
    patch.title = savedNodeTitle(t);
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
    throwOnServerTrouble(floorError);
    if (floorError || !floor) return { ok: false, reason: "Plan not found." };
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
      throwOnServerTrouble(nodeTypeErr);
      if (
        nodeTypeErr ||
        (nodeType
          ? nodeType.walkthrough_id !== null && nodeType.walkthrough_id !== access.walkthroughId
          : !(await isWalkOwnersCategory(access.walkthroughId, input.nodeTypeId)))
      ) {
        return { ok: false, reason: "Category not found." };
      }
    }
    patch.node_type_id = input.nodeTypeId || null;
  }
  if (input.location !== undefined) {
    const location = normalizeSuiteText(input.location, "Location", NODE_LOCATION_MAX);
    if (!location.ok) return { ok: false, reason: location.reason };
    patch.location = location.value;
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
    .maybeSingle();
  throwOnServerTrouble(error);
  if (error) return { ok: false, reason: dbErrorReason(error, NODE_SAVE_FAILED) };
  // Deleted between the look-up and the save.
  if (!data) return { ok: false, reason: "Node not found." };

  // Pin moves and titles update optimistically. Route revalidation would
  // remount the PDF renderer and briefly invalidate pin portal targets.
  return { ok: true, updatedAt: data.updated_at };
}

export type DeleteNodeResult =
  | { ok: true }
  | { ok: false; reason: string; changedSince?: true };

// A delete kept offline longer than this is checked against the last month.
const MAX_QUEUED_DELETE_AGE_MS = 30 * 24 * 60 * 60_000;

export async function deleteNodeAction(input: {
  nodeId: string;
  /**
   * How long ago, by the device's own clock, a delete kept offline was made
   * (#610). The age, not the time, so a device clock that is off doesn't
   * matter. A note, photo, video or audio link of the Node changed since
   * then means work this delete never saw: the Node is kept.
   */
  queuedAgeMs?: number;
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
  throwOnServerTrouble(lookupErr);
  if (lookupErr || !node) return { ok: false, reason: "Node not found." };

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: node.walkthrough_id,
    permission: "write",
    failOnTrouble: true,
  });
  if (!access) return { ok: false, reason: "Node not found." };

  if (typeof input.queuedAgeMs === "number" && Number.isFinite(input.queuedAgeMs)) {
    const ageMs = Math.min(Math.max(0, input.queuedAgeMs), MAX_QUEUED_DELETE_AGE_MS);
    const madeAt = new Date(Date.now() - ageMs).toISOString();
    for (const table of ["notes", "media_assets", "audio_ranges"] as const) {
      const { data: newer, error: newerErr } = await supabase
        .from(table)
        .select("id")
        .eq("node_id", input.nodeId)
        .eq("walkthrough_id", access.walkthroughId)
        .is("deleted_at", null)
        .gt("updated_at", madeAt)
        .limit(1);
      throwOnServerTrouble(newerErr);
      if (newerErr) return { ok: false, reason: dbErrorReason(newerErr, NODE_SAVE_FAILED) };
      if (newer && newer.length > 0) {
        return { ok: false, reason: NODE_CHANGED_SINCE_DELETE_REASON, changedSince: true };
      }
    }
  }

  // Keep node and dependent tombstones for offline replay identity.
  const now = new Date().toISOString();
  const { error: nodeErr } = await supabase
    .from("nodes")
    .update({ deleted_at: now })
    .eq("id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId);
  throwOnServerTrouble(nodeErr);
  if (nodeErr) return { ok: false, reason: dbErrorReason(nodeErr, NODE_SAVE_FAILED) };

  // Hard FK cascades would discard dependent offline-replay identity. Rows
  // already deleted keep their own time, so undo leaves them deleted.
  await supabase
    .from("notes")
    .update({ deleted_at: now })
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null);
  await supabase
    .from("media_assets")
    .update({ deleted_at: now })
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null);
  await supabase
    .from("audio_ranges")
    .update({ deleted_at: now })
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null);

  // Photo and video files stay in Storage while the rows are tombstoned so
  // undo can bring the node back whole. restoreNodeAction clears the same
  // tombstones.
  // Client state applies the tombstone without remounting PDF wrappers.
  return { ok: true };
}

export type RestoreNodeResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

/**
 * Undo for deleteNodeAction: clears the node tombstone and the tombstones its
 * notes, media and audio ranges got in the same delete (same deleted_at).
 * Rows deleted earlier on their own stay deleted.
 */
export async function restoreNodeAction(input: {
  nodeId: string;
}): Promise<RestoreNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: node, error: lookupErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id, deleted_at, updated_at")
    .eq("id", input.nodeId)
    .maybeSingle();
  throwOnServerTrouble(lookupErr);
  if (lookupErr || !node) return { ok: false, reason: "Node not found." };

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: node.walkthrough_id,
    permission: "write",
    failOnTrouble: true,
  });
  if (!access) return { ok: false, reason: "Node not found." };
  if (!node.deleted_at) return { ok: true, updatedAt: node.updated_at };

  const deletedAt = node.deleted_at as string;
  const { data, error } = await supabase
    .from("nodes")
    .update({ deleted_at: null })
    .eq("id", input.nodeId)
    .eq("walkthrough_id", access.walkthroughId)
    .eq("deleted_at", deletedAt)
    .select("updated_at")
    .maybeSingle();
  throwOnServerTrouble(error);
  if (error || !data)
    return { ok: false, reason: dbErrorReason(error, NODE_SAVE_FAILED) };

  for (const table of ["notes", "media_assets", "audio_ranges"] as const) {
    await supabase
      .from(table)
      .update({ deleted_at: null })
      .eq("node_id", input.nodeId)
      .eq("walkthrough_id", access.walkthroughId)
      .eq("deleted_at", deletedAt);
  }

  return { ok: true, updatedAt: data.updated_at };
}

const NOTE_VERSION_CONFLICT_REASON =
  "Notes changed in another session. Review both versions to merge.";

export type NoteConflictPayload = {
  currentText: string;
  currentVersion: number;
  currentUpdatedAt: string;
};

export type UpsertNodeNotesInput = {
  nodeId: string;
  text: string;
  inputKind?: "typed" | "stylus";
  expectedVersion?: number;
};
export type UpsertNodeNotesResult =
  | { ok: true; updatedAt: string; version?: number }
  | { ok: false; reason: string; conflict?: NoteConflictPayload };

function parseNoteVersion(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    return Number(value);
  }
  return undefined;
}

function isValidExpectedVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isNoteVersionConflictError(
  error: { code?: unknown; message?: unknown } | null | undefined,
): boolean {
  return (
    isRevisionConflictCode(error?.code) ||
    (typeof error?.message === "string" &&
      error.message.includes("note version conflict"))
  );
}

async function resolveNoteVersionConflict(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  walkthroughId: string;
  nodeId: string | null;
  text: string;
  dbInputKind: "typed" | "freehand";
  expectedVersion?: number;
}): Promise<UpsertNodeNotesResult> {
  let query = input.supabase
    .from("notes")
    .select("text, version, updated_at, input_kind")
    .eq("walkthrough_id", input.walkthroughId)
    .is("deleted_at", null);

  if (input.nodeId) {
    query = query.eq("node_id", input.nodeId);
  } else {
    query = query.is("node_id", null).is("floor_id", null);
  }

  const { data: latestNote } = await query.maybeSingle();
  const currentVersion = parseNoteVersion(latestNote?.version) ?? 0;
  const currentText = typeof latestNote?.text === "string" ? latestNote.text : "";
  const currentUpdatedAt =
    typeof latestNote?.updated_at === "string" ? latestNote.updated_at : "";

  if (
    latestNote &&
    typeof input.expectedVersion === "number" &&
    currentVersion > input.expectedVersion &&
    currentText === input.text &&
    latestNote.input_kind === input.dbInputKind
  ) {
    return {
      ok: true,
      updatedAt: currentUpdatedAt || new Date().toISOString(),
      version: currentVersion,
    };
  }

  return {
    ok: false,
    reason: NOTE_VERSION_CONFLICT_REASON,
    conflict: {
      currentText,
      currentVersion,
      currentUpdatedAt,
    },
  };
}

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
  if (input.inputKind && !["typed", "stylus"].includes(input.inputKind))
    return { ok: false, reason: "Invalid note input type." };
  if (
    input.expectedVersion !== undefined &&
    !isValidExpectedVersion(input.expectedVersion)
  ) {
    return { ok: false, reason: "Invalid note version." };
  }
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

  const activeRecording = await findActiveWalkthroughRecording(
    supabase,
    access.walkthroughId,
  );
  const dbInputKind = input.inputKind === "stylus" ? "freehand" : "typed";
  const adminSupabase = createSupabaseAdminClient();
  const rpcArgs: Record<string, unknown> = {
    p_actor_id: user.id,
    p_walkthrough_id: access.walkthroughId,
    p_node_id: input.nodeId,
    p_text: input.text,
    p_input_kind: dbInputKind,
    p_created_during_recording_id: activeRecording?.id ?? null,
    p_client_id: randomUUID(),
  };
  if (input.expectedVersion !== undefined) {
    rpcArgs.p_expected_version = input.expectedVersion;
  }
  const { data, error } = await adminSupabase.rpc(
    "upsert_walkthrough_note_content",
    rpcArgs,
  );
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) {
    if (isNoteVersionConflictError(error)) {
      return resolveNoteVersionConflict({
        supabase,
        walkthroughId: access.walkthroughId,
        nodeId: input.nodeId,
        text: input.text,
        dbInputKind,
        expectedVersion: input.expectedVersion,
      });
    }
    return { ok: false, reason: "Could not save notes." };
  }
  const version = parseNoteVersion(row.version);
  // No revalidate — notes UI is local; debounced auto-save shouldn't bounce the page.
  return {
    ok: true,
    updatedAt: String(row.updated_at),
    ...(version !== undefined ? { version } : {}),
  };
}

export type UpsertWalkthroughNotesInput = {
  walkthroughId: string;
  text: string;
  expectedVersion?: number;
};
export type UpsertWalkthroughNotesResult =
  | { ok: true; updatedAt: string; version?: number }
  | { ok: false; reason: string; conflict?: NoteConflictPayload };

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
  if (
    input.expectedVersion !== undefined &&
    !isValidExpectedVersion(input.expectedVersion)
  ) {
    return { ok: false, reason: "Invalid note version." };
  }
  const contentSecurity = assertSafeTipTapContentJsonString(input.text);
  if (!contentSecurity.ok) return contentSecurity;

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  const activeRecording = await findActiveWalkthroughRecording(
    supabase,
    access.walkthroughId,
  );
  const adminSupabase = createSupabaseAdminClient();
  const rpcArgs: Record<string, unknown> = {
    p_actor_id: user.id,
    p_walkthrough_id: access.walkthroughId,
    p_node_id: null,
    p_text: input.text,
    p_input_kind: "typed",
    p_created_during_recording_id: activeRecording?.id ?? null,
    p_client_id: randomUUID(),
  };
  if (input.expectedVersion !== undefined) {
    rpcArgs.p_expected_version = input.expectedVersion;
  }
  const { data, error } = await adminSupabase.rpc(
    "upsert_walkthrough_note_content",
    rpcArgs,
  );
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) {
    if (isNoteVersionConflictError(error)) {
      return resolveNoteVersionConflict({
        supabase,
        walkthroughId: access.walkthroughId,
        nodeId: null,
        text: input.text,
        dbInputKind: "typed",
        expectedVersion: input.expectedVersion,
      });
    }
    return { ok: false, reason: "Could not save notes." };
  }
  const version = parseNoteVersion(row.version);
  // No revalidate — walkthrough-notes drawer is local; debounced auto-save shouldn't bounce the page.
  return {
    ok: true,
    updatedAt: String(row.updated_at),
    ...(version !== undefined ? { version } : {}),
  };
}
