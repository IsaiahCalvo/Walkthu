"use server";
import {commitDrawingHistory} from "@/lib/drawing-history-mutation";
import type {HistoryDirection} from "@/lib/drawing-history";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import {
  parsePageOrder,
  type PageCopyReference,
  type PageOrderReference,
} from "@/lib/page-order";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import { createClient } from "@/utils/supabase/server";
import type { SavePageOrderResult } from "./page-order-actions";

type PreparedCopy = PageCopyReference & {
  nodeMap: Record<string, string>;
  mediaMap: Record<string, { id: string; path: string; sourcePath: string }>;
  blobMap: Record<string, string>;
};
type BlobCopy = { source: string; destination: string };
class PageCopyError extends Error {}
const BUCKET = "walkthrough-assets";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function copyPageOrderAction(input: {
  walkthroughId: string;
  expectedRevision: number;
  order: PageOrderReference[];
  copies: PageCopyReference[];
},direction:HistoryDirection="commit"): Promise<SavePageOrderResult> {
  const order = parsePageOrder(input?.order);
  if (
    !order ||
    !UUID.test(input.walkthroughId) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0 ||
    !Array.isArray(input.copies) ||
    !input.copies.length ||
    input.copies.length > 50
  )
    return { ok: false, reason: "Invalid page copy." };
  const targets = new Set<string>();
  for (const copy of input.copies) {
    if (!copy || typeof copy !== "object")
      return { ok: false, reason: "Invalid page copy." };
    const target = `${copy.floorId}:${copy.pageIndex}`,
      ref = order.find(
        (page) =>
          page.floorId === copy.floorId && page.pageIndex === copy.pageIndex,
      );
    if (
      !ref ||
      ref.sourcePageIndex === undefined ||
      ref.hidden ||
      targets.has(target) ||
      !Number.isSafeInteger(copy.sourcePageIndex) ||
      copy.sourcePageIndex < 0 ||
      copy.sourcePageIndex > 2_147_483_647
    )
      return { ok: false, reason: "Invalid page copy." };
    targets.add(target);
  }
  const user = await requireUser(),
    supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access)
    return { ok: false, reason: "You cannot copy pages in this walkthrough." };
  let admin: ReturnType<typeof createSupabaseAdminClient> | null = null;
  const prepared: PreparedCopy[] = [],
    blobs: BlobCopy[] = [];
  let commitAttempted = false;
  try {
    for (const copy of input.copies) {
      const { data: nodes, error } = await supabase
        .from("nodes")
        .select("id")
        .eq("walkthrough_id", input.walkthroughId)
        .eq("floor_id", copy.floorId)
        .eq("page_index", copy.sourcePageIndex)
        .is("deleted_at", null)
        .limit(2001);
      if (error || !nodes || nodes.length > 2000)
        throw new PageCopyError(
          "Could not load the page’s nodes. Reload and try again.",
        );
      const nodeMap = Object.fromEntries(
          nodes.map((node) => [node.id, randomUUID()]),
        ),
        nodeIds = nodes.map((node) => node.id);
      const entry: PreparedCopy = {
        ...copy,
        nodeMap,
        mediaMap: {},
        blobMap: {},
      };
      if (nodeIds.length) {
        for (let offset = 0; offset < nodeIds.length; offset += 100) {
          const batch = nodeIds.slice(offset, offset + 100);
          const [media, notes] = await Promise.all([
            supabase
              .from("media_assets")
              .select("id,node_id,storage_path")
              .eq("walkthrough_id", input.walkthroughId)
              .in("node_id", batch)
              .is("deleted_at", null)
              .limit(501),
            supabase
              .from("notes")
              .select("id,node_id,drawing_path")
              .eq("walkthrough_id", input.walkthroughId)
              .in("node_id", batch)
              .is("deleted_at", null)
              .limit(2001),
          ]);
          if (
            media.error ||
            notes.error ||
            !media.data ||
            !notes.data ||
            media.data.length > 500 ||
            notes.data.length > 2000
          )
            throw new PageCopyError(
              "Could not load the page’s attached content. Reload and try again.",
            );
          for (const item of media.data) {
            const id = randomUUID(),
              extension =
                item.storage_path
                  .split(".")
                  .pop()
                  ?.replace(/[^a-zA-Z0-9]/g, "")
                  .slice(0, 12) || "bin",
              path = `${user.id}/walkthroughs/${input.walkthroughId}/nodes/${nodeMap[item.node_id]}/media/${id}.${extension}`;
            entry.mediaMap[item.id] = {
              id,
              path,
              sourcePath: item.storage_path,
            };
            entry.blobMap[item.storage_path] = path;
            blobs.push({ source: item.storage_path, destination: path });
          }
          for (const note of notes.data)
            if (note.drawing_path && !entry.blobMap[note.drawing_path]) {
              const path = `${user.id}/walkthroughs/${input.walkthroughId}/nodes/${nodeMap[note.node_id]}/media/${randomUUID()}.png`;
              entry.blobMap[note.drawing_path] = path;
              blobs.push({ source: note.drawing_path, destination: path });
            }
        }
      }
      for (const [source, destination] of Object.entries(entry.blobMap)) {
        entry.blobMap[encodeURI(source)] = encodeURI(destination);
        entry.blobMap[encodeURIComponent(source)] =
          encodeURIComponent(destination);
      }
      prepared.push(entry);
    }
    if (blobs.length > 500)
      throw new PageCopyError("Copy fewer pages with attached files at once.");
    if (blobs.length) {
      admin = createSupabaseAdminClient();
      const bucket = admin.storage.from(BUCKET),
        sizes = new Map<string, number>();
      let total = 0;
      for (const blob of blobs) {
        let size = sizes.get(blob.source);
        if (size === undefined) {
          const info = await bucket.info(blob.source);
          const details = info.data as {
            size?: unknown;
            metadata?: { size?: unknown };
          } | null;
          size = Number(details?.size ?? details?.metadata?.size);
          if (info.error || !Number.isSafeInteger(size) || size < 0)
            throw new PageCopyError(
              "An attached file could not be copied. Your original page is unchanged.",
            );
          sizes.set(blob.source, size);
        }
        total += size;
      }
      if (!Number.isSafeInteger(total))
        throw new PageCopyError("Copy fewer attached files at once.");
      const quota = await assertWalkthroughStorageAvailable({
        supabase,
        plan: user.accountPlan,
        additionalBytes: total,
      });
      if (!quota.ok) throw new PageCopyError(quota.reason);
      // These paths are generated here from authorized rows, never supplied by a
      // caller. Storage requires a committed exact-row reference, so the server
      // copies files before the single atomic metadata/page-order transaction.
      for (let index = 0; index < blobs.length; index += 4) {
        const results = await Promise.all(
          blobs
            .slice(index, index + 4)
            .map((blob) => bucket.copy(blob.source, blob.destination)),
        );
        if (results.some((result) => result.error))
          throw new PageCopyError(
            "An attached file could not be copied. Your original page is unchanged.",
          );
      }
    }
    commitAttempted = true;
    const { data, error } = await commitDrawingHistory(supabase,"copy",{
      p_walkthrough_id: input.walkthroughId,
      p_expected_revision: input.expectedRevision,
      p_order: order,
      p_copies: prepared,
    },direction);
    if (error)
      throw new PageCopyError(
        "Could not save the copied pages. Reload and try again.",
      );
    const saved = parsePageOrder(data?.order);
    if (!saved || !Number.isSafeInteger(data?.revision) || data.revision < 0)
      throw new PageCopyError(
        "Could not confirm the copied pages. Reload before trying again.",
      );
    if (data.status === "conflict") {
      await cleanupCopies(admin, blobs, true);
      return {
        ok: false,
        conflict: true,
        order: saved,
        revision: data.revision,
        reason:
          "Pages changed in another session. The latest order has been loaded.",
      };
    }
    if (data.status !== "saved")
      throw new PageCopyError(
        "Could not confirm the copied pages. Reload before trying again.",
      );
    await cleanupCopies(admin, blobs, true);
    revalidatePath(`/walkthroughs/${input.walkthroughId}`);
    return { ok: true, order: saved, revision: data.revision };
  } catch (error) {
    await cleanupCopies(admin, blobs, commitAttempted);
    return {
      ok: false,
      reason:
        error instanceof PageCopyError
          ? error.message
          : "Could not confirm the copied pages. Reload before trying again.",
    };
  }
}
async function cleanupCopies(
  admin: ReturnType<typeof createSupabaseAdminClient> | null,
  blobs: BlobCopy[],
  uncertainCommit: boolean,
) {
  if (!admin || !blobs.length) return;
  try {
    const paths = blobs.map((blob) => blob.destination);
    let removable = paths;
    if (uncertainCommit) {
      const [media, notes] = await Promise.all([
        admin
          .from("media_assets")
          .select("storage_path")
          .in("storage_path", paths),
        admin.from("notes").select("drawing_path").in("drawing_path", paths),
      ]);
      if (media.error || notes.error) return;
      const referenced = new Set([
        ...(media.data ?? []).map((row) => row.storage_path),
        ...(notes.data ?? []).map((row) => row.drawing_path),
      ]);
      removable = paths.filter((path) => !referenced.has(path));
    }
    if (removable.length) await admin.storage.from(BUCKET).remove(removable);
  } catch {
    /* Retaining an unconfirmed object is safer than deleting saved content. */
  }
}
