"use server";

import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import {
  isAddedPageIndex,
  parsePageOrder,
  pageOrderKey,
  type PageOrderReference,
} from "@/lib/page-order";
import { copyPageLocation } from "@/lib/page-locations";
import { readCuePages } from "@/lib/transcript-cue-pages";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import { isRevisionConflictCode } from "@/lib/postgres-conflict";

export type SavePageOrderResult =
  | { ok: true; order: PageOrderReference[]; revision: number }
  | {
      ok: false;
      conflict: true;
      order: PageOrderReference[];
      revision: number;
      reason: string;
    }
  | { ok: false; reason: string };

export async function savePageOrderAction(input: {
  walkthroughId: string;
  expectedRevision: number;
  order: PageOrderReference[];
}): Promise<SavePageOrderResult> {
  const order = parsePageOrder(input?.order);
  if (
    !order ||
    (order.length > 0 && order.every((page) => page.hidden)) ||
    typeof input.walkthroughId !== "string" ||
    !input.walkthroughId ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0
  ) {
    return { ok: false, reason: "Invalid page order." };
  }
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) {
    return { ok: false, reason: "You cannot change pages in this walkthrough." };
  }
  const { data, error } = await supabase.rpc("save_walkthrough_page_order", {
    p_walkthrough_id: input.walkthroughId,
    p_expected_revision: input.expectedRevision,
    p_order: order,
  });
  if (error) {
    return {
      ok: false,
      reason:
        error.message === "The page source has changed. Reload before reordering."
          ? error.message
          : "Could not save the page order. Try again.",
    };
  }
  const result = data as { status?: unknown; revision?: unknown; order?: unknown } | null;
  const savedOrder = parsePageOrder(result?.order);
  const revision = result?.revision;
  if (!savedOrder || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) {
    return { ok: false, reason: "Could not confirm the page order. Reload and try again." };
  }
  if (result?.status === "conflict") {
    return {
      ok: false,
      conflict: true,
      order: savedOrder,
      revision,
      reason: "Pages changed in another window. The latest order is now showing.",
    };
  }
  if (result?.status !== "saved") {
    return { ok: false, reason: "Could not confirm the page order. Reload and try again." };
  }
  return { ok: true, order: savedOrder, revision };
}

const WALKTHROUGH_ASSETS_BUCKET = "walkthrough-assets";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Each file is one call, and Cloudflare stops a request at 50 (KAL-979).
const MAX_COPIED_FILES = 35;

function fileExtension(path: string) {
  const name = path.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return /^[a-z0-9]{1,10}$/.test(extension) ? extension : "bin";
}

/**
 * Copies one page, after Survey's Copy page: the copy is a new page in the
 * order that shows the same sheet, with its own copies of the page's nodes,
 * photos, notes, audio clips and drawings. Each attachment gets its own new
 * file, so deleting a node on one page never removes a file the other page
 * uses. The database copies the rows in one step; the files are copied first
 * and removed again if that step fails.
 */
export async function copyPageAction(input: {
  walkthroughId: string;
  expectedRevision: number;
  order: PageOrderReference[];
  copy: { floorId: string; contentPageIndex: number; pageIndex: number };
}): Promise<SavePageOrderResult> {
  const order = parsePageOrder(input?.order);
  const copy = input?.copy;
  if (
    !order ||
    typeof input.walkthroughId !== "string" ||
    !UUID.test(input.walkthroughId) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0 ||
    !copy ||
    typeof copy.floorId !== "string" ||
    !UUID.test(copy.floorId) ||
    !Number.isSafeInteger(copy.contentPageIndex) ||
    copy.contentPageIndex < 0 ||
    !Number.isSafeInteger(copy.pageIndex) ||
    !isAddedPageIndex(copy.pageIndex)
  ) {
    return { ok: false, reason: "Invalid page copy." };
  }
  const floorId = copy.floorId.toLowerCase();
  const entryAt = order.findIndex(
    (page) => pageOrderKey(page) === pageOrderKey({ floorId, pageIndex: copy.pageIndex }),
  );
  const entry = order[entryAt];
  // A copy of a blank page is blank too; its nodes and marks still copy.
  if (!entry || entry.hidden || entry.sourcePageIndex === undefined) {
    return { ok: false, reason: "Invalid page copy." };
  }
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) {
    return { ok: false, reason: "You cannot change pages in this walkthrough." };
  }

  // The copy needs an index no row has ever used: an undone copy keeps its
  // rows, and deleted rows still count, so the server picks past them all.
  const highest = await Promise.all(
    ["nodes", "annotations", "imported_pdf_annotation_edits"].map((table) =>
      supabase
        .from(table)
        .select("page_index")
        .eq("walkthrough_id", input.walkthroughId)
        .eq("floor_id", floorId)
        .gt("page_index", copy.pageIndex - 1)
        .order("page_index", { ascending: false })
        .limit(1),
    ),
  );
  if (highest.some((result) => result.error)) {
    return { ok: false, reason: "Could not copy the page. Try again." };
  }
  let pageIndex = copy.pageIndex;
  for (const result of highest) {
    const used = (result.data?.[0] as { page_index?: unknown } | undefined)?.page_index;
    if (typeof used === "number" && used >= pageIndex) pageIndex = used + 1;
  }
  for (const page of order) {
    if (page !== entry && page.floorId === floorId) pageIndex = Math.max(pageIndex, page.pageIndex + 1);
  }
  if (pageIndex !== copy.pageIndex) order[entryAt] = { ...entry, pageIndex };

  const { data: nodes, error: nodesError } = await readCuePages<{ id: string }>((start, end) =>
    supabase
      .from("nodes")
      .select("id")
      .eq("walkthrough_id", input.walkthroughId)
      .eq("floor_id", floorId)
      .eq("page_index", copy.contentPageIndex)
      .is("deleted_at", null)
      .order("id")
      .range(start, end),
  );
  if (nodesError || !nodes) return { ok: false, reason: "Could not copy the page. Try again." };
  const nodeMap: Record<string, string> = {};
  for (const node of nodes) nodeMap[node.id as string] = randomUUID();
  const nodeIds = Object.keys(nodeMap);

  const mediaMap: Record<string, { id: string; path: string; sourcePath: string }> = {};
  const blobMap: Record<string, string> = {};
  if (nodeIds.length) {
    // The whole walk's files, picked here: the names of a few hundred Nodes make
    // a request too long to send.
    const [media, notes] = await Promise.all([
      readCuePages<{ id: string; node_id: string; storage_path: string | null }>((start, end) =>
        supabase
          .from("media_assets")
          .select("id,node_id,storage_path")
          .eq("walkthrough_id", input.walkthroughId)
          .not("node_id", "is", null)
          .is("deleted_at", null)
          .order("id")
          .range(start, end),
      ),
      readCuePages<{ node_id: string; drawing_path: string | null }>((start, end) =>
        supabase
          .from("notes")
          .select("node_id,drawing_path")
          .eq("walkthrough_id", input.walkthroughId)
          .not("node_id", "is", null)
          .not("drawing_path", "is", null)
          .is("deleted_at", null)
          .order("id")
          .range(start, end),
      ),
    ]);
    if (media.error || notes.error || !media.data || !notes.data) {
      return { ok: false, reason: "Could not copy the page. Try again." };
    }
    const prefix = `${user.id}/walkthroughs/${input.walkthroughId}/nodes/`;
    for (const row of media.data) {
      const sourcePath = row.storage_path as string | null;
      const newNodeId = nodeMap[row.node_id as string];
      if (!sourcePath || !newNodeId) continue;
      const id = randomUUID();
      const path = `${prefix}${newNodeId}/media/${id}.${fileExtension(sourcePath)}`;
      mediaMap[row.id as string] = { id, path, sourcePath };
      blobMap[sourcePath] = path;
    }
    for (const row of notes.data) {
      const sourcePath = row.drawing_path as string | null;
      const newNodeId = nodeMap[row.node_id as string];
      if (!sourcePath || !newNodeId || blobMap[sourcePath]) continue;
      blobMap[sourcePath] = `${prefix}${newNodeId}/media/${randomUUID()}.${fileExtension(sourcePath)}`;
    }
  }
  if (Object.keys(blobMap).length > MAX_COPIED_FILES) {
    return { ok: false, reason: "This page has too many attachments to copy." };
  }

  const bucket = supabase.storage.from(WALKTHROUGH_ASSETS_BUCKET);
  const copied: string[] = [];
  const removeCopies = async () => {
    if (copied.length) await bucket.remove(copied).catch(() => undefined);
  };
  for (const [from, to] of Object.entries(blobMap)) {
    const { error } = await bucket.copy(from, to);
    if (error) {
      await removeCopies();
      return { ok: false, reason: "Could not copy the page's attachments. Try again." };
    }
    copied.push(to);
  }

  const { data, error } = await supabase.rpc("copy_walkthrough_pages", {
    p_walkthrough_id: input.walkthroughId,
    p_expected_revision: input.expectedRevision,
    p_order: order,
    p_copies: [
      {
        floorId,
        sourcePageIndex: copy.contentPageIndex,
        pageIndex,
        nodeMap,
        mediaMap,
        blobMap,
      },
    ],
  });
  const result = data as { status?: unknown; revision?: unknown; order?: unknown } | null;
  const savedOrder = parsePageOrder(result?.order);
  const revision = result?.revision;
  if (error || !savedOrder || typeof revision !== "number" || !Number.isSafeInteger(revision)) {
    await removeCopies();
    return {
      ok: false,
      reason:
        isRevisionConflictCode(error?.code)
          ? "The page changed while copying. Reload and try again."
          : "Could not copy the page. Try again.",
    };
  }
  if (result?.status === "conflict") {
    await removeCopies();
    return {
      ok: false,
      conflict: true,
      order: savedOrder,
      revision,
      reason: "Pages changed in another window. The latest order is now showing.",
    };
  }
  if (result?.status !== "saved") {
    await removeCopies();
    return { ok: false, reason: "Could not confirm the page copy. Reload and try again." };
  }
  await copyPageLocation(supabase, {
    ownerId: user.id,
    walkthroughId: input.walkthroughId,
    floorId,
    fromPageIndex: copy.contentPageIndex,
    toPageIndex: pageIndex,
  });
  return { ok: true, order: savedOrder, revision };
}
