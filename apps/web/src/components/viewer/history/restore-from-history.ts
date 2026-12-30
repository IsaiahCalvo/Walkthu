import { mutateSavedAnnotationsAction } from "@/app/actions/annotation-actions";
import { orUnreachable } from "@/lib/server-reach";
import { restoreMediaAction } from "@/app/actions/media-actions";
import { restoreNodeAction } from "@/app/actions/node-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { createClient } from "@/utils/supabase/client";
import type { WalkHistoryRow } from "./walk-history";

const FAILED = "Couldn’t bring it back. Try again.";
const MEDIA = new Set(["photo", "video", "audio"]);

/** A note, and a mark of the PDF itself, come back with Undo only. */
export function canBringBack(row: WalkHistoryRow): boolean {
  return (
    row.action_type === "delete" &&
    row.annotation_type !== "note" &&
    row.annotation_type !== "page" &&
    // A mark of the PDF itself has an id made of three parts.
    (row.mark_ids?.length ?? 0) > 0 &&
    !row.mark_ids!.some((id) => id.includes(":"))
  );
}

/** Puts back what a delete line took away. Answers the trouble in words, or null. */
export async function bringBack(walkthroughId: string, row: WalkHistoryRow): Promise<string | null> {
  const ids = row.mark_ids ?? [];
  try {
    if (row.annotation_type === "node") {
      for (const nodeId of ids) {
        const result = await restoreNodeAction({ nodeId });
        if (!result.ok) return result.reason;
        dispatchWalkthroughEvent("walkthrough.node.restored", { walkthroughId, nodeId });
        dispatchWalkthroughEvent("walkthrough.node.placed", { walkthroughId, nodeId });
      }
      // A Node deleted before this walk was opened is not on the page's list yet.
      dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId });
      return null;
    }
    if (MEDIA.has(row.annotation_type ?? "")) {
      for (const mediaAssetId of ids) {
        const result = await restoreMediaAction({ mediaAssetId });
        if (!result.ok) return result.reason;
      }
      dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId });
      return null;
    }
    return await bringBackMarks(walkthroughId, ids);
  } catch {
    return FAILED;
  }
}

async function bringBackMarks(walkthroughId: string, ids: readonly string[]): Promise<string | null> {
  const { data, error } = await createClient()
    .from("annotations")
    .select("id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at, created_at, owner_id")
    .eq("walkthrough_id", walkthroughId)
    .in("id", [...ids])
    .not("deleted_at", "is", null);
  if (error) return FAILED;
  const gone = data ?? [];
  if (gone.length === 0) return null;
  const result = await orUnreachable(mutateSavedAnnotationsAction({
    walkthroughId,
    mutationId: crypto.randomUUID(),
    operations: gone.map((row) => ({ type: "restore", annotationId: row.id, expectedRevision: row.version })),
  }));
  if (!result.ok) return typeof result.reason === "string" ? result.reason : FAILED;
  const saved = new Map(result.annotations.map((row) => [row.id, row]));
  const annotations = gone.map((row): AnnotationRecord => {
    const now = saved.get(row.id);
    return {
      id: row.id,
      walkthrough_id: row.walkthrough_id,
      floor_id: row.floor_id,
      pageIndex: row.page_index,
      kind: row.kind,
      stroke: now?.stroke ?? row.stroke,
      revision: now?.revision ?? row.version,
      updated_at: now?.updatedAt ?? row.updated_at,
      ...(row.owner_id ? { authorId: row.owner_id } : {}),
      ...(row.created_at ? { createdAt: row.created_at } : {}),
    };
  });
  dispatchWalkthroughEvent("walkthrough.annotations.restored", { walkthroughId, annotations });
  dispatchWalkthroughEvent("walkthrough.plan.edited", { walkthroughId });
  return null;
}
