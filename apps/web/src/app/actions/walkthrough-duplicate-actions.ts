"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { planConfigFor } from "@/lib/account-plan";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  buildDuplicatePlan,
  duplicateName,
  MAX_DUPLICATE_FILES,
  type DuplicateSourceRows,
} from "@/lib/walkthrough-duplicate";
import { createClient } from "@/utils/supabase/server";
import { isRevisionConflictCode } from "@/lib/postgres-conflict";

export type DuplicateWalkthroughResult =
  | { ok: true; walkthroughId: string; name: string }
  | { ok: false; reason: string };

const BUCKET = "walkthrough-assets";
const FAILED = "Could not duplicate the walkthrough. Try again.";

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function readSourceRows(
  supabase: Supabase,
  walkthroughId: string,
): Promise<DuplicateSourceRows | null> {
  const floors = await supabase
    .from("floors")
    .select("id,active_asset_id")
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null);
  if (floors.error || !floors.data) return null;
  const floorIds = floors.data.map((floor) => floor.id as string);

  const [assets, nodes, notes, nodeTypes] = await Promise.all([
    floorIds.length
      ? supabase
          .from("floor_assets")
          .select("id,floor_id,storage_path,source_asset_id,kind,format,original_filename")
          .eq("walkthrough_id", walkthroughId)
          .in("floor_id", floorIds)
          .is("deleted_at", null)
      : Promise.resolve({ data: [], error: null }),
    floorIds.length
      ? supabase
          .from("nodes")
          .select("id,floor_id")
          .eq("walkthrough_id", walkthroughId)
          .in("floor_id", floorIds)
          .is("deleted_at", null)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("notes")
      .select("node_id,floor_id,drawing_path,created_during_recording_id")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .not("drawing_path", "is", null),
    supabase
      .from("node_types")
      .select("id,icon_storage_path")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null),
  ]);
  if (assets.error || nodes.error || notes.error || nodeTypes.error) return null;

  const nodeIds = (nodes.data ?? []).map((node) => node.id as string);
  const media = nodeIds.length
    ? await supabase
        .from("media_assets")
        .select("id,node_id,storage_path")
        .eq("walkthrough_id", walkthroughId)
        .in("node_id", nodeIds)
        .is("deleted_at", null)
    : { data: [], error: null };
  if (media.error) return null;

  const nodeSet = new Set(nodeIds);
  const floorSet = new Set(floorIds);
  // The same notes the database copies: on a copied node, or a walkthrough or
  // page note made outside a recording.
  const drawingNotes = (notes.data ?? []).filter((note) =>
    note.node_id
      ? nodeSet.has(note.node_id as string)
      : !note.created_during_recording_id && (!note.floor_id || floorSet.has(note.floor_id as string)),
  );

  return {
    floors: floors.data as DuplicateSourceRows["floors"],
    assets: (assets.data ?? []) as DuplicateSourceRows["assets"],
    nodes: (nodes.data ?? []) as DuplicateSourceRows["nodes"],
    media: (media.data ?? []) as DuplicateSourceRows["media"],
    drawingNotes: drawingNotes as DuplicateSourceRows["drawingNotes"],
    nodeTypes: (nodeTypes.data ?? []) as DuplicateSourceRows["nodeTypes"],
  };
}

/**
 * Duplicates a walkthrough, like Survey's Duplicate: pages, nodes (with their
 * shared device id), node photos, notes and drawings. Recordings and
 * transcripts stay with the original.
 *
 * Storage only takes objects under a walkthrough that exists, so the copy
 * starts as an empty walkthrough, files are copied into it, and one database
 * call fills it. Any failure removes the copied files and the empty
 * walkthrough.
 */
export async function duplicateWalkthroughAction(input: {
  walkthroughId: string;
}): Promise<DuplicateWalkthroughResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "read",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };
  const sourceId = access.walkthroughId;

  const { data: source, error: sourceError } = await supabase
    .from("walkthroughs")
    .select("name,organization_id")
    .eq("id", sourceId)
    .is("deleted_at", null)
    .maybeSingle();
  if (sourceError || !source) return { ok: false, reason: "Walkthrough not found." };

  const limit = planConfigFor(user.accountPlan ?? "free").activeWalkthroughLimit;
  if (limit !== null) {
    const { count, error } = await supabase
      .from("walkthroughs")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .is("archived_at", null);
    if (error) return { ok: false, reason: FAILED };
    if ((count ?? 0) >= limit) {
      return {
        ok: false,
        reason: `Free accounts are limited to ${limit} active documents. Upgrade to Pro for unlimited documents.`,
      };
    }
  }

  const rows = await readSourceRows(supabase, sourceId);
  if (!rows) return { ok: false, reason: FAILED };

  const newWalkthroughId = randomUUID();
  const name = duplicateName(String(source.name ?? ""));
  const plan = buildDuplicatePlan({
    userId: user.id,
    walkthroughId: newWalkthroughId,
    name,
    rows,
    newId: randomUUID,
  });
  const files = Object.entries(plan.blobs);
  if (files.length > MAX_DUPLICATE_FILES) {
    return { ok: false, reason: "This walkthrough has too many files to duplicate." };
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return { ok: false, reason: FAILED };
  }
  const bucket = admin.storage.from(BUCKET);

  // Every path came from a row the person can read, so the service copy
  // never reaches a file they couldn't open themselves.
  let bytes = 0;
  for (let at = 0; at < files.length; at += 8) {
    const sizes = await Promise.all(
      files.slice(at, at + 8).map(([from]) => bucket.info(from)),
    );
    for (const size of sizes) {
      if (size.error || !size.data) return { ok: false, reason: FAILED };
      bytes += Number(size.data.size) || 0;
    }
  }
  const quota = await assertWalkthroughStorageAvailable({
    supabase,
    plan: user.accountPlan,
    additionalBytes: bytes,
  });
  if (!quota.ok) {
    return {
      ok: false,
      reason: quota.reason.replace("This upload", "This copy"),
    };
  }

  // Keep the copy in the source's Company only for an active member.
  let organizationId: string | null = null;
  if (source.organization_id) {
    const { data: member } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("organization_id", source.organization_id)
      .eq("user_id", user.id)
      .eq("status", "active")
      .maybeSingle();
    organizationId = member ? (source.organization_id as string) : null;
  }

  const { error: shellError } = await supabase.from("walkthroughs").insert({
    id: newWalkthroughId,
    owner_id: user.id,
    organization_id: organizationId,
    client_id: randomUUID(),
    name,
  });
  if (shellError) return { ok: false, reason: FAILED };

  const copied: string[] = [];
  const undo = async (reason: string): Promise<DuplicateWalkthroughResult> => {
    if (copied.length) await bucket.remove(copied).catch(() => undefined);
    await admin
      .from("walkthroughs")
      .delete()
      .eq("id", newWalkthroughId)
      .eq("owner_id", user.id)
      .then(
        () => undefined,
        () => undefined,
      );
    return { ok: false, reason };
  };

  for (let at = 0; at < files.length; at += 8) {
    const batch = files.slice(at, at + 8);
    const results = await Promise.all(batch.map(([from, to]) => bucket.copy(from, to)));
    results.forEach((result, index) => {
      if (!result.error) copied.push(batch[index][1]);
    });
    if (results.some((result) => result.error)) return undo(FAILED);
  }

  const { data, error } = await supabase.rpc("duplicate_walkthrough", {
    p_source_walkthrough_id: sourceId,
    p_plan: plan,
  });
  if (error || data !== newWalkthroughId) {
    if (error?.message === "Node type not found") {
      return undo(
        "Some Categories in this walkthrough belong to another account, so it can't be duplicated here.",
      );
    }
    return undo(
      isRevisionConflictCode(error?.code)
        ? "The walkthrough changed while copying. Try again."
        : FAILED,
    );
  }

  revalidatePath("/");
  return { ok: true, walkthroughId: newWalkthroughId, name };
}
