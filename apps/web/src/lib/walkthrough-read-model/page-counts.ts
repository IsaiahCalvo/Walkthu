import { pgrErrorFields } from "./errors";
import { isAddedPageIndex, parsePageOrder, type PageOrderReference } from "@/lib/page-order";
import { inIdChunks } from "@/lib/in-id-chunks";
import { readCuePages } from "@/lib/transcript-cue-pages";
import { MAX_PAGE_RASTERS } from "@/lib/pdf-page-raster-limit";
import type { createClient } from "@/utils/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** One plan of a walkthrough and how many pages its file has. */
export type PlanPages = { id: string; walkthrough_id: string; active_asset_id: string | null; filePages: number };

/**
 * How many pages the plans hold together, as the viewer's Pages list counts
 * them: every page of each file, with added pages and without deleted ones.
 */
export function countPages(plans: readonly PlanPages[], order: readonly PageOrderReference[]): number {
  return plans.reduce((total, plan) => {
    const own = order.filter((page) => page.floorId === plan.id && page.assetId === plan.active_asset_id);
    const added = own.filter((page) => isAddedPageIndex(page.pageIndex) && !page.hidden && (page.sourcePageIndex ?? 0) < plan.filePages);
    const deleted = own.filter((page) => page.hidden && page.pageIndex < plan.filePages);
    return total + plan.filePages + added.length - deleted.length;
  }, 0);
}

/**
 * Pages of each walkthrough, by its id. The database keeps no page count: a
 * PDF has one saved picture for each page after the first
 * (lib/pdf-page-rasters.ts), so those are counted. A walkthrough is left out
 * when it can't be read, or when a file is past the last page that gets one.
 */
export async function loadPageCounts(
  supabase: Supabase,
  ids: string[],
  orders: Promise<{ data: unknown }>,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!ids.length) return counts;
  try {
    // Many walks with many plans pass both the 1,000 rows of one answer and
    // the ids one address can carry (KAL-1048).
    const { data: floors, error } = await inIdChunks<Omit<PlanPages, "filePages">>(ids, (walks) =>
      readCuePages((start, end) =>
        supabase.from("floors")
          .select("id,walkthrough_id,active_asset_id").in("walkthrough_id", walks).is("deleted_at", null)
          .order("id").range(start, end)));
    if (error) throw error;
    const rows = floors ?? [];
    const fileOf = new Map(rows.flatMap(({ id, active_asset_id: file }) => (file ? [[id, file] as const] : [])));
    if (!fileOf.size) return counts;
    const { data: pictured, error: pictureError } = await inIdChunks<{ id: string; pictures?: { count?: number }[] }>(
      [...fileOf.keys()],
      (plansNow) => supabase.from("floors")
        .select("id,pictures:floor_assets!floor_assets_floor_id_fkey(count)")
        .in("id", plansNow)
        .in("pictures.source_asset_id", plansNow.map((id) => fileOf.get(id)!))
        .eq("pictures.kind", "raster")
        .like("pictures.original_filename", "page-%")
        .is("pictures.deleted_at", null),
    );
    if (pictureError) throw pictureError;
    const pictures = new Map((pictured ?? []).map((row) => [row.id, row.pictures?.[0]?.count ?? 0]));
    const plans = new Map<string, PlanPages[]>();
    for (const row of rows) {
      // Its file isn't there yet: the open walk shows no page for it either.
      if (!row.active_asset_id) continue;
      plans.set(row.walkthrough_id, [...(plans.get(row.walkthrough_id) ?? []), { ...row, filePages: 1 + (pictures.get(row.id) ?? 0) }]);
    }
    const { data: walks } = await orders;
    const orderOf = new Map(
      (Array.isArray(walks) ? (walks as { id?: unknown; page_order?: unknown }[]) : []).map((walk) => [walk.id, parsePageOrder(walk.page_order) ?? []]),
    );
    for (const [id, own] of plans) {
      if (own.every(({ filePages }) => filePages < MAX_PAGE_RASTERS)) counts.set(id, countPages(own, orderOf.get(id) ?? []));
    }
  } catch (error) {
    console.error("[loadPageCounts]", pgrErrorFields(error));
  }
  return counts;
}

/** How long a new file's pictures may still be on their way. */
const PICTURES_ON_THEIR_WAY_MS = 60_000;

/**
 * The count, once it can be trusted. The pictures it is counted by are made
 * the first time a walkthrough is opened: until then, one page a plan may
 * only be the first of many (a duplicate of a three page file read "1 page").
 * The same goes for the first minute of a new file, while they are being saved.
 */
export function knownPages(
  counted: number | undefined,
  plans: number,
  opened: boolean,
  createdAt?: string,
  now = Date.now(),
): number | undefined {
  if (counted === undefined || counted > plans) return counted;
  const isNew = createdAt !== undefined && now - Date.parse(createdAt) < PICTURES_ON_THEIR_WAY_MS;
  return opened && !isNew ? counted : undefined;
}
