import { loadPageCounts } from "./page-counts";
import { createClient } from "@/utils/supabase/server";
import { pgrErrorFields } from "./errors";
import {
  loadPdfRasterThumbnails,
  thumbnailAssetFromRow,
  thumbnailFrom,
  type ThumbnailAssetRow,
} from "./list";
import { createStorageUrlSigner } from "./storage-urls";
import type { WalkthroughSummary } from "./types";

export type ArchivedWalkthrough = {
  id: string;
  name: string;
  archived_at?: string | null;
  updated_at?: string | null;
  /** How many pages it has. Left out when it can't be read. */
  pages?: number;
  thumbnail?: WalkthroughSummary["thumbnail"];
};

/** Pictures for the newest this many; the rest show a plain page. */
const PICTURED = 60;

/** A person's own archived walks, newest first, with a picture and a page
 * count each. Those two are extras: without them the list still shows. */
export async function getArchivedWalkthroughs(ownerId: string): Promise<ArchivedWalkthrough[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("walkthroughs").select("id,name,archived_at,updated_at,page_order")
    .eq("owner_id", ownerId).is("deleted_at", null).not("archived_at", "is", null)
    .order("archived_at", { ascending: false }).order("id");
  if (error) throw new Error("Could not load Archive.");
  const rows = (data ?? []) as (ArchivedWalkthrough & { page_order?: unknown })[];
  const ids = rows.slice(0, PICTURED).map(({ id }) => id);
  const [pictures, pages] = await Promise.all([
    loadPictures(supabase, ids).catch((failure: unknown) => {
      console.error("[getArchivedWalkthroughs:plans]", pgrErrorFields(failure));
      return new Map<string, ArchivedWalkthrough["thumbnail"]>();
    }),
    loadPageCounts(supabase, ids, Promise.resolve({ data: rows })),
  ]);
  return rows.map(({ page_order: _order, ...row }) => ({
    ...row,
    ...(pages.has(row.id) ? { pages: pages.get(row.id) } : {}),
    ...(pictures.has(row.id) ? { thumbnail: pictures.get(row.id) } : {}),
  }));
}

type FloorRow = { id: string; walkthrough_id: string; active_asset_id: string | null };

async function loadPictures(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]) {
  const pictures = new Map<string, ArchivedWalkthrough["thumbnail"]>();
  if (!ids.length) return pictures;
  const { data: floorData, error: floorError } = await supabase.from("floors")
    .select("id,walkthrough_id,active_asset_id")
    .in("walkthrough_id", ids).is("deleted_at", null)
    .order("level_index").order("created_at").order("id");
  if (floorError) throw floorError;
  const firsts = new Map<string, FloorRow>();
  for (const floor of (floorData ?? []) as FloorRow[]) {
    if (!firsts.has(floor.walkthrough_id)) firsts.set(floor.walkthrough_id, floor);
  }
  const assetIds = [...firsts.values()].flatMap(({ active_asset_id: id }) => (id ? [id] : []));
  if (!assetIds.length) return pictures;
  const { data: assetData, error: assetError } = await supabase.from("floor_assets")
    .select("id,kind,format,storage_path,original_filename,width,height")
    .in("id", assetIds).is("deleted_at", null);
  if (assetError) throw assetError;
  const assets = new Map<string, ThumbnailAssetRow>();
  for (const asset of (assetData ?? []) as {
    id: string; kind: string; format: string; storage_path: string;
    original_filename: string | null; width: number | null; height: number | null;
  }[]) {
    assets.set(asset.id, {
      file_format: asset.format,
      thumbnail_asset_id: asset.id,
      thumbnail_asset_kind: asset.kind,
      thumbnail_asset_format: asset.format,
      thumbnail_asset_storage_path: asset.storage_path,
      thumbnail_asset_original_filename: asset.original_filename,
      thumbnail_asset_width: asset.width,
      thumbnail_asset_height: asset.height,
    });
  }
  const rasters = await loadPdfRasterThumbnails(supabase, [...assets.values()]);
  const signer = createStorageUrlSigner(supabase);
  await Promise.all([...firsts].map(async ([walkthroughId, floor]) => {
    const row = assets.get(floor.active_asset_id ?? "");
    if (!row) return;
    const thumbnail = await thumbnailFrom(row, thumbnailAssetFromRow(row), rasters.get(row.thumbnail_asset_id!), signer);
    pictures.set(walkthroughId, thumbnail);
  }));
  return pictures;
}
