import { createMobileSupabaseReplayClient, supabase } from "@/lib/supabase";
import { createUuid } from "@/lib/ids";

export type DocumentScope = { userId: string; walkthroughId: string; floorId: string; assetId: string };
export type PdfScope = DocumentScope & { sourceAssetId: string };
export type ShapeTarget = { sourceId: string; subtype: "Square" | "Circle" };
export type CommentTarget = { userId: string; walkthroughId: string; floorId: string; pageIndex: number } &
  ({ annotationId: string } | { imported: ShapeTarget & Pick<PdfScope, "assetId" | "sourceAssetId"> });
export type Proposal = {
  sourceId: string; expectedRevision: number; rotationDeg: number; hidden: boolean;
  style?: object; copySourceId?: string; copyOrigin?: Omit<PdfScope, "userId"> & { sourcePageIndex: number };
  box: { leftPct: number; topPct: number; widthPct: number; heightPct: number };
};

// Bind every operation to the identity that opened the sheet, even if the
// global client changes account while a network request is in flight.
async function client(userId: string) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || session.user.id !== userId) throw new Error("Reopen this document with the original account.");
  return createMobileSupabaseReplayClient(session.access_token);
}

export async function openPdf(scope: DocumentScope) {
  const db = await client(scope.userId);
  const { data: asset, error } = await db.from("floor_assets").select("storage_path,source_asset_id,format")
    .eq("walkthrough_id", scope.walkthroughId).eq("floor_id", scope.floorId).eq("id", scope.assetId)
    .is("deleted_at", null).single();
  if (error || !asset) throw new Error("Couldn’t open the plan. Check your connection and access.");
  if (asset.format !== "pdf") throw new Error("This floor uses an image. Choose a PDF floor to select text or edit shapes.");
  const sourceAssetId = asset.source_asset_id ?? scope.assetId;
  const source = sourceAssetId === scope.assetId ? asset : (await db.from("floor_assets").select("storage_path")
    .eq("walkthrough_id", scope.walkthroughId).eq("floor_id", scope.floorId).eq("id", sourceAssetId)
    .is("deleted_at", null).single()).data;
  if (!source?.storage_path) throw new Error("The source PDF is unavailable.");
  const result = await db.storage.from("walkthrough-assets").createSignedUrl(source.storage_path, 600);
  if (!result.data?.signedUrl) throw new Error("Couldn’t open the PDF. Check your connection.");
  return { url: result.data.signedUrl, scope: { ...scope, sourceAssetId } as PdfScope };
}

// Capture checks the active asset for edits before requesting a signed
// download. For the editor the exact source is already known.
export async function pageEdits(scope: DocumentScope & { sourceAssetId?: string }, pageIndex: number) {
  const db = await client(scope.userId);
  const query = db.from("imported_pdf_annotation_edits")
    .select("source_asset_id,source_annotation_id,copy_source_id,copy_origin,left_pct,top_pct,width_pct,height_pct,rotation_deg,hidden,style,revision,updated_at", { count: "exact" })
    .eq("walkthrough_id", scope.walkthroughId).eq("floor_id", scope.floorId).eq("asset_id", scope.assetId)
    .eq("page_index", pageIndex);
  if (scope.sourceAssetId) query.eq("source_asset_id", scope.sourceAssetId);
  const { data, error, count } = await query;
  if (error || !data || count !== data.length) throw new Error("Couldn’t load all PDF edits. Reopen the sheet before editing.");
  return data;
}

export async function saveShape(scope: PdfScope, pageIndex: number, item: Proposal) {
  const { walkthroughId, floorId, assetId, sourceAssetId } = scope;
  const origin = item.copyOrigin;
  if (origin && (origin.walkthroughId !== walkthroughId || origin.floorId !== floorId ||
      origin.assetId !== assetId || origin.sourceAssetId !== sourceAssetId)) throw new Error("The PDF has changed.");
  const db = await client(scope.userId);
  const edit = {
    sourceId: item.sourceId, expectedRevision: item.expectedRevision, ...item.box, rotationDeg: item.rotationDeg,
    hidden: item.hidden, style: item.style ?? {}, copySourceId: item.copySourceId ?? null,
    ...(origin ? { copyOrigin: origin } : {}),
  };
  const { data, error } = await db.rpc("commit_selected_annotation_edits", {
    p_walkthrough_id: walkthroughId, p_mutation_id: createUuid(), p_native_operations: [],
    p_imported_groups: [{ floorId, assetId, sourceAssetId, pageIndex, edits: [edit] }],
  });
  const group = data?.imported?.[0];
  const row = group?.rows?.[0];
  if (error || group?.scope?.assetId !== assetId || group.scope.sourceAssetId !== sourceAssetId ||
      group.scope.floorId !== floorId || group.scope.pageIndex !== pageIndex || row?.source_id !== item.sourceId ||
      row.revision !== item.expectedRevision + 1 || row.hidden !== item.hidden) {
    throw new Error(error?.code === "40001" ? "This shape changed. Reload to see the latest version." : "Couldn’t confirm the save. Reload before editing.");
  }
  return row.revision as number;
}

export type Reply = { id: string; thread_id: string | null; author_id: string; body: string; deleted_at: string | null };
export async function loadComments(target: CommentTarget): Promise<Reply[]> {
  const db = await client(target.userId);
  const query = db.from("annotation_comments").select("id,thread_id,author_id,body,deleted_at", { count: "exact" })
    .eq("walkthrough_id", target.walkthroughId).eq("floor_id", target.floorId).eq("page_index", target.pageIndex);
  const { data, error, count } = await ("imported" in target ? query.contains("imported_mark", target.imported)
    : query.eq("annotation_id", target.annotationId)).order("created_at").order("id");
  if (error || !data || count !== data.length) throw new Error("Couldn’t load the conversation.");
  // Imported replies carry the root id, never a second imported_mark.
  if (!("imported" in target) || !data.length) return data;
  const replies = await db.from("annotation_comments").select("id,thread_id,author_id,body,deleted_at", { count: "exact" })
    .eq("walkthrough_id", target.walkthroughId).eq("floor_id", target.floorId).eq("page_index", target.pageIndex)
    .in("thread_id", data.map(row => row.id)).order("created_at").order("id");
  if (replies.error || !replies.data || replies.count !== replies.data.length) throw new Error("Couldn’t load replies.");
  return [...data, ...replies.data];
}

export async function postComment(target: CommentTarget, body: string, id: string, threadId: string | null) {
  const db = await client(target.userId);
  const args = { p_id: id, p_walkthrough_id: target.walkthroughId, p_floor_id: target.floorId,
    p_page_index: target.pageIndex, p_body: body, p_mentions: [] };
  const { data, error } = "imported" in target && !threadId
    ? await db.rpc("add_imported_shape_comment", { ...args, p_imported_mark: target.imported })
    : await db.rpc("add_annotation_comment", { ...args, p_annotation_id: "annotationId" in target ? target.annotationId : null, p_thread_id: threadId });
  if (error || !data) throw new Error("Couldn’t post. Check sync and access, then try again.");
}
