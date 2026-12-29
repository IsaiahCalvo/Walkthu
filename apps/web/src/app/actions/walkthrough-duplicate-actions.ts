"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { readCuePages } from "@/lib/transcript-cue-pages";
import { planConfigFor } from "@/lib/account-plan";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  buildDuplicatePlan,
  duplicateName,
  duplicateStem,
  MAX_DUPLICATE_FILES,
  seededIds,
  type DuplicateSourceRows,
} from "@/lib/walkthrough-duplicate";
import { createClient } from "@/utils/supabase/server";
import { isRevisionConflictCode } from "@/lib/postgres-conflict";

/** Where a copy with many files goes on from. */
export type DuplicateNextPass = { walkthroughId: string; from: number; planKey: string };

export type DuplicateWalkthroughResult =
  | { ok: true; walkthroughId: string; name: string }
  | { ok: false; reason: string; next?: DuplicateNextPass };

const BUCKET = "walkthrough-assets";
// Cloudflare stops a request at 50 calls (KAL-979), and each file is one. The
// reads and checks round them take up to 20.
const FILES_PER_PASS = 26;
const CHANGED = "The walkthrough changed while copying. Try again.";
const VIEWER_CANNOT_COPY = "Viewers can look but not copy this document.";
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

  // In pages, and by walkthrough rather than by a list of ids: Supabase cuts
  // an answer at 1,000 rows, and a long list of ids makes the address too long.
  const [assets, allNodes, notes, nodeTypes, allMedia] = await Promise.all([
    readCuePages<DuplicateSourceRows["assets"][number] & { floor_id: string }>((start, end) =>
      supabase
        .from("floor_assets")
        .select("id,floor_id,storage_path,source_asset_id,kind,format,original_filename")
        .eq("walkthrough_id", walkthroughId)
        .is("deleted_at", null)
        .order("id")
        .range(start, end),
    ),
    readCuePages<DuplicateSourceRows["nodes"][number]>((start, end) =>
      supabase
        .from("nodes")
        .select("id,floor_id")
        .eq("walkthrough_id", walkthroughId)
        .is("deleted_at", null)
        .order("id")
        .range(start, end),
    ),
    readCuePages<{
      node_id: string | null; floor_id: string | null; drawing_path: string; created_during_recording_id: string | null;
    }>((start, end) =>
      supabase
        .from("notes")
        .select("node_id,floor_id,drawing_path,created_during_recording_id")
        .eq("walkthrough_id", walkthroughId)
        .is("deleted_at", null)
        .not("drawing_path", "is", null)
        .order("id")
        .range(start, end),
    ),
    supabase
      .from("node_types")
      .select("id,icon_storage_path")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null),
    readCuePages<DuplicateSourceRows["media"][number]>((start, end) =>
      supabase
        .from("media_assets")
        .select("id,node_id,storage_path")
        .eq("walkthrough_id", walkthroughId)
        .not("node_id", "is", null)
        .is("deleted_at", null)
        .order("id")
        .range(start, end),
    ),
  ]);
  if (assets.error || allNodes.error || notes.error || nodeTypes.error || allMedia.error) return null;

  const floorSet = new Set(floorIds);
  const nodes = (allNodes.data ?? []).filter((node) => floorSet.has(node.floor_id));
  const nodeSet = new Set(nodes.map((node) => node.id));
  const media = (allMedia.data ?? []).filter((row) => row.node_id && nodeSet.has(row.node_id));
  // The same notes the database copies: on a copied node, or a walkthrough or
  // page note made outside a recording.
  const drawingNotes = (notes.data ?? []).filter((note) =>
    note.node_id
      ? nodeSet.has(note.node_id as string)
      : !note.created_during_recording_id && (!note.floor_id || floorSet.has(note.floor_id as string)),
  );

  // Always in the same order, so every pass builds the same plan.
  const sorted = <T>(rows: unknown, key: (row: T) => string) =>
    [...((rows ?? []) as T[])].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  const byId = (row: { id: string }) => row.id;
  return {
    floors: sorted<DuplicateSourceRows["floors"][number]>(floors.data, byId),
    assets: sorted<DuplicateSourceRows["assets"][number]>((assets.data ?? []).filter((asset) => floorSet.has(asset.floor_id)), byId),
    nodes: sorted<DuplicateSourceRows["nodes"][number]>(nodes, byId),
    media: sorted<DuplicateSourceRows["media"][number]>(media, byId),
    drawingNotes: sorted<DuplicateSourceRows["drawingNotes"][number]>(drawingNotes, (note) => note.drawing_path),
    nodeTypes: sorted<DuplicateSourceRows["nodeTypes"][number]>(nodeTypes.data, byId),
  };
}

type Admin = ReturnType<typeof createSupabaseAdminClient>;

/** Names the copy may not take: the person's own documents that start the same. */
async function takenNames(supabase: Supabase, userId: string, sourceName: string): Promise<string[]> {
  const start = duplicateStem(sourceName).slice(0, 150).replace(/[\\%_]/g, "\\$&");
  const { data } = await supabase.from("walkthroughs").select("name")
    .eq("owner_id", userId).is("deleted_at", null).ilike("name", `${start}%`).limit(1000);
  return Array.isArray(data) ? data.map((row) => String(row.name ?? "")) : [];
}

/** The copy's name, and only while nothing has been filled into it. */
async function unfinishedCopyName(admin: Admin, walkthroughId: string, userId: string) {
  const [walk, floors] = await Promise.all([
    admin.from("walkthroughs").select("name").eq("id", walkthroughId).eq("owner_id", userId)
      .is("deleted_at", null).maybeSingle(),
    admin.from("floors").select("id").eq("walkthrough_id", walkthroughId).limit(1),
  ]);
  return !walk.error && walk.data && !floors.error && floors.data?.length === 0 ? String(walk.data.name) : null;
}

/** Total bytes of the files, from Storage's own record in one call. */
async function totalFileBytes(admin: Admin, paths: string[]): Promise<number | null> {
  if (!paths.length) return 0;
  const { data, error } = await admin.rpc("r2_read_status", { p_paths: paths });
  if (error || !Array.isArray(data)) return null;
  const sizes = new Map(
    (data as { path: string; storage_size: number | string | null }[]).map((row) => [row.path, row.storage_size]),
  );
  let total = 0;
  for (const path of paths) {
    const size = sizes.get(path);
    if (size === null || size === undefined) return null;
    total += Number(size) || 0;
  }
  return total;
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
 *
 * A walkthrough with many files takes several passes: the answer carries
 * `next`, and duplicateWalkthrough (components/upload/home) sends it back
 * until the copy is done, or deletes the copy when a later pass fails.
 */
export async function duplicateWalkthroughAction(input: {
  walkthroughId: string;
  next?: DuplicateNextPass;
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
  // As in Survey: someone who may only look can't take a copy of their own.
  if (!access.canWrite) return { ok: false, reason: VIEWER_CANNOT_COPY };
  const sourceId = access.walkthroughId;

  const { data: source, error: sourceError } = await supabase
    .from("walkthroughs")
    .select("name,organization_id")
    .eq("id", sourceId)
    .is("deleted_at", null)
    .maybeSingle();
  if (sourceError || !source) return { ok: false, reason: "Walkthrough not found." };

  let admin: Admin;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return { ok: false, reason: FAILED };
  }
  const next = input.next;
  const startedName = next ? await unfinishedCopyName(admin, String(next.walkthroughId), user.id) : null;
  if (next && startedName === null) {
    return { ok: false, reason: FAILED };
  }

  const limit = planConfigFor(user.accountPlan ?? "free").activeWalkthroughLimit;
  if (!next && limit !== null) {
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

  const newWalkthroughId = next?.walkthroughId ?? randomUUID();
  const bucket = admin.storage.from(BUCKET);
  const copied: string[] = [];
  const undo = async (reason: string): Promise<DuplicateWalkthroughResult> => {
    // Files from earlier passes are in there too: duplicateWalkthrough
    // deletes it as any document, files and all.
    if (next) return { ok: false, reason };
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

  const rows = await readSourceRows(supabase, sourceId);
  if (!rows) return { ok: false, reason: FAILED };

  const sourceName = String(source.name ?? "");
  const name = startedName ?? duplicateName(sourceName, await takenNames(supabase, user.id, sourceName));
  const plan = buildDuplicatePlan({
    userId: user.id,
    walkthroughId: newWalkthroughId,
    name,
    rows,
    newId: seededIds(newWalkthroughId),
  });
  const planKey = createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  const files = Object.entries(plan.blobs);

  if (next) {
    // The files already copied sit where the first pass's plan put them.
    if (next.planKey !== planKey || !Number.isInteger(next.from) || next.from < 1) return undo(CHANGED);
  } else {
    if (files.length > MAX_DUPLICATE_FILES) {
      return { ok: false, reason: "This walkthrough has too many files to duplicate." };
    }
    // Every path came from a row the person can read, so the service copy
    // never reaches a file they couldn't open themselves.
    const bytes = await totalFileBytes(admin, files.map(([from]) => from));
    if (bytes === null) return { ok: false, reason: FAILED };
    const quota = await assertWalkthroughStorageAvailable({
      supabase,
      plan: user.accountPlan,
      billingPlanId: user.billingPlanId,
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
  }

  const from = next?.from ?? 0;
  const until = Math.min(files.length, from + FILES_PER_PASS);
  for (let at = from; at < until; at += 8) {
    const batch = files.slice(at, Math.min(at + 8, until));
    const results = await Promise.all(batch.map(([source, target]) => bucket.copy(source, target)));
    results.forEach((result, index) => {
      if (!result.error) copied.push(batch[index][1]);
    });
    if (results.some((result) => result.error)) return undo(FAILED);
  }
  if (until < files.length) {
    return {
      ok: false,
      reason: `Copied ${until} of ${files.length} files.`,
      next: { walkthroughId: newWalkthroughId, from: until, planKey },
    };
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
        ? CHANGED
        : FAILED,
    );
  }

  revalidatePath("/");
  return { ok: true, walkthroughId: newWalkthroughId, name };
}
