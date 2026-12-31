import { parsePageOrder, type PageRotationDegrees } from "@/lib/page-order";
import { createClient } from "@/utils/supabase/server";
import { loadWalkthroughPermissions } from "./walkthrough-permissions";
import { ListReadError, pgrErrorFields, readOnceSignedIn } from "./errors";
import { floorAssetPreviewProxyUrl } from "./floor-asset-proxy-url";
import { loadHomeExtras } from "./home-extras";
import { knownPages, loadPageCounts } from "./page-counts";
import { readHomeWalkthroughRows, type HomeWalkthroughRows } from "./home-walkthrough-rows";
import { createStorageUrlSigner, type StorageUrlSigner } from "./storage-urls";
import type { FloorAssetRecord, WalkthroughSummary } from "./types";
import { lockFromRow, type WalkthroughLock } from "@/lib/walkthrough-lock-copy";
import { matchesSearch } from "@/lib/search-match";

export const DEFAULT_WALKTHROUGH_PAGE_SIZE = 50;
export const MAX_WALKTHROUGH_PAGE_SIZE = 100;
const MAX_SEARCH_SCAN_BATCHES = 100;
const ALLOWED_STATUS_FILTERS = new Set(["draft", "field-ready"]);

export type WalkthroughListCursor = {
  updatedAt: string;
  id: string;
};

export type WalkthroughListPageInfo = {
  hasNextPage: boolean;
  nextCursor: WalkthroughListCursor | null;
};

export type WalkthroughListPage = {
  walkthroughs: WalkthroughSummary[];
  pageInfo: WalkthroughListPageInfo;
};

export type WalkthroughListPageOptions = {
  limit?: number;
  cursor?: WalkthroughListCursor | null;
  query?: string;
  status?: string;
};

export async function getWalkthroughs(): Promise<WalkthroughSummary[]> {
  const page = await getWalkthroughsPage();
  return page.walkthroughs;
}

export async function getWalkthroughsPage(
  options: WalkthroughListPageOptions = {},
): Promise<WalkthroughListPage> {
  const supabase = await createClient();
  const limit = clampWalkthroughPageSize(options.limit);
  const rpcLimit = limit + 1;
  const cursor = options.cursor ?? null;
  const trimmedQuery = options.query?.trim().toLowerCase() ?? "";
  const statusFilter = options.status?.trim() ?? "";

  let rows: WalkthroughHomeSummaryRow[];
  if (!trimmedQuery && !statusFilter) {
    const { data: summaries, error } = await readOnceSignedIn(() => supabase.rpc(
      "get_walkthrough_home_summary",
      {
        p_limit: rpcLimit,
        p_before_updated_at: cursor?.updatedAt ?? null,
        p_before_id: cursor?.id ?? null,
      },
    ));

    if (error) {
      console.error("[getWalkthroughs:summary]", pgrErrorFields(error));
      throw new ListReadError("documents");
    }

    rows = (summaries as WalkthroughHomeSummaryRow[] | null) ?? [];
  } else {
    const matched: WalkthroughHomeSummaryRow[] = [];
    let scanCursor: WalkthroughListCursor | null = cursor;
    const batchLimit = MAX_WALKTHROUGH_PAGE_SIZE;

    for (let batchIndex = 0; batchIndex < MAX_SEARCH_SCAN_BATCHES; batchIndex += 1) {
      const { data: summaries, error } = await supabase.rpc(
        "get_walkthrough_home_summary",
        {
          p_limit: batchLimit + 1,
          p_before_updated_at: scanCursor?.updatedAt ?? null,
          p_before_id: scanCursor?.id ?? null,
        },
      );

      if (error) {
        console.error("[getWalkthroughs:summary]", pgrErrorFields(error));
        throw new ListReadError("documents");
      }

      const batchRows = (summaries as WalkthroughHomeSummaryRow[] | null) ?? [];
      if (batchRows.length === 0) break;

      const batchHasMore = batchRows.length > batchLimit;
      const currentBatch = batchRows.slice(0, batchLimit);
      for (const row of currentBatch) {
        if (statusFilter && row.status !== statusFilter) continue;
        if (
          trimmedQuery &&
          !matchesSearch(row.name, trimmedQuery) &&
          !matchesSearch(row.address ?? "", trimmedQuery)
        ) {
          continue;
        }
        matched.push(row);
        if (matched.length > limit) break;
      }

      if (matched.length > limit || !batchHasMore) break;
      const batchLast = currentBatch.at(-1);
      if (
        !batchLast ||
        (scanCursor &&
          batchLast.updated_at === scanCursor.updatedAt &&
          batchLast.id === scanCursor.id)
      ) {
        break;
      }
      scanCursor = { updatedAt: batchLast.updated_at, id: batchLast.id };
    }

    rows = matched;
  }

  if (rows.length === 0) return emptyWalkthroughPage();

  const pageRows = rows.slice(0, limit);
  const hasNextPage = rows.length > limit;
  const lastRow = pageRows.at(-1);

  const storageUrlSigner = createStorageUrlSigner(supabase);
  const walkthroughRows = readHomeWalkthroughRows(
    supabase,
    pageRows.map(({ id }) => id),
  );
  const [pdfRasterThumbnails, permissions, thumbnailRotations, extras, locks, pageCounts] =
    await Promise.all([
      loadPdfRasterThumbnails(supabase, pageRows),
      loadWalkthroughPermissions(supabase, pageRows, walkthroughRows),
      loadThumbnailRotations(walkthroughRows, pageRows),
      loadHomeExtras(
        supabase,
        pageRows.map(({ id }) => id),
        undefined,
        new Map(pageRows.map(({ id, owner_id }) => [id, owner_id])),
        walkthroughRows,
      ),
      loadLocks(walkthroughRows),
      loadPageCounts(supabase, pageRows.map(({ id }) => id), walkthroughRows),
    ]);

  const walkthroughs = await Promise.all(
    pageRows.map(async (w) => {
      const thumbnailAsset = thumbnailAssetFromRow(w);
      const rasterThumbnail = thumbnailAsset
        ? pdfRasterThumbnails.get(thumbnailAsset.id)
        : undefined;
      const rotation = thumbnailRotations.get(w.id);
      const permission = permissions?.get(w.id);
      const floors = numberOrZero(w.floors_count);
      const pages = knownPages(pageCounts.get(w.id), floors, Boolean(extras.openedAt?.has(w.id)), extras.createdAt.get(w.id));
      return {
        id: w.id,
        name: w.name,
        address: w.address,
        status: w.status,
        updated_at: w.updated_at,
        owner_id: w.owner_id,
        ...(extras.createdAt.has(w.id) ? { created_at: extras.createdAt.get(w.id) } : {}),
        ...(extras.projects.has(w.id) ? { project: extras.projects.get(w.id) } : {}),
        ...((extras.projectIds?.get(w.id)?.length ?? 0) > 1 ? { project_ids: extras.projectIds.get(w.id) } : {}),
        ...(extras.sizes.has(w.id) ? { size_bytes: extras.sizes.get(w.id) } : {}),
        ...(extras.sharedByMe?.has(w.id) ? { shared_by_me: true } : {}),
        ...(extras.labels?.get(w.id)?.length ? { labels: extras.labels.get(w.id) } : {}),
        ...(extras.openedAt?.has(w.id) ? { opened_at: extras.openedAt.get(w.id) } : {}),
        // null: open for editing. Left out: the database can't lock yet.
        ...(locks ? { lock: locks.get(w.id) ?? null } : {}),
        ...(permission ? { can_delete: permission.canDelete } : {}),
        ...(permission?.canEdit !== undefined ? { can_edit: permission.canEdit } : {}),
        thumbnail: await thumbnailFrom(w, thumbnailAsset, rasterThumbnail, storageUrlSigner, rotation),
        stats: {
          floors,
          ...(pages !== undefined ? { pages } : {}),
          nodes: numberOrZero(w.nodes_count),
          notes: numberOrZero(w.notes_count),
          photos: numberOrZero(w.photos_count),
          audioMs: numberOrZero(w.audio_ms),
          fileFormat: w.file_format ?? null,
        },
      };
    }),
  );

  return {
    walkthroughs,
    pageInfo: {
      hasNextPage,
      nextCursor:
        hasNextPage && lastRow
          ? { updatedAt: lastRow.updated_at, id: lastRow.id }
          : null,
    },
  };
}

export function parseWalkthroughListSearchParams(
  searchParams: URLSearchParams,
):
  | { ok: true; options: WalkthroughListPageOptions }
  | { ok: false; status: number; error: string } {
  const limitParam = searchParams.get("limit");
  const limit =
    limitParam === null ? DEFAULT_WALKTHROUGH_PAGE_SIZE : Number(limitParam);

  if (!Number.isInteger(limit) || limit < 1) {
    return { ok: false, status: 400, error: "Invalid limit" };
  }

  const beforeUpdatedAt = searchParams.get("beforeUpdatedAt");
  const beforeId = searchParams.get("beforeId");
  if (Boolean(beforeUpdatedAt) !== Boolean(beforeId)) {
    return { ok: false, status: 400, error: "Incomplete cursor" };
  }

  if (beforeUpdatedAt && Number.isNaN(Date.parse(beforeUpdatedAt))) {
    return { ok: false, status: 400, error: "Invalid beforeUpdatedAt" };
  }

  if (beforeId && !isUuid(beforeId)) {
    return { ok: false, status: 400, error: "Invalid beforeId" };
  }

  const rawQuery = searchParams.get("q");
  const query = rawQuery ? rawQuery.trim() : "";
  const rawStatus = searchParams.get("status");
  const status = rawStatus ? rawStatus.trim() : "";
  if (status && !ALLOWED_STATUS_FILTERS.has(status)) {
    return { ok: false, status: 400, error: "Invalid status" };
  }

  return {
    ok: true,
    options: {
      limit: clampWalkthroughPageSize(limit),
      cursor:
        beforeUpdatedAt && beforeId
          ? { updatedAt: beforeUpdatedAt, id: beforeId }
          : null,
      ...(query ? { query } : {}),
      ...(status ? { status } : {}),
    },
  };
}

type WalkthroughHomeSummaryRow = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  owner_id: string;
  floors_count: number | string | null;
  nodes_count: number | string | null;
  notes_count: number | string | null;
  photos_count: number | string | null;
  audio_ms: number | string | null;
  file_format: string | null;
  thumbnail_asset_id: string | null;
  thumbnail_asset_kind: string | null;
  thumbnail_asset_format: string | null;
  thumbnail_asset_storage_path: string | null;
  thumbnail_asset_original_filename: string | null;
  thumbnail_asset_width: number | null;
  thumbnail_asset_height: number | null;
};

/** The plan file a list's picture is made from. */
export type ThumbnailAssetRow = Pick<
  WalkthroughHomeSummaryRow,
  | "file_format"
  | "thumbnail_asset_id"
  | "thumbnail_asset_kind"
  | "thumbnail_asset_format"
  | "thumbnail_asset_storage_path"
  | "thumbnail_asset_original_filename"
  | "thumbnail_asset_width"
  | "thumbnail_asset_height"
>;

/** The picture's address: the small first page made at upload, else the file. */
export async function thumbnailFrom(
  row: ThumbnailAssetRow,
  asset: FloorAssetRecord | null,
  raster: PdfRasterThumbnail | undefined,
  signer: Pick<StorageUrlSigner, "signedAssetUrl">,
  rotation?: PageRotationDegrees,
): Promise<WalkthroughSummary["thumbnail"]> {
  if (raster) {
    return {
      format: raster.format,
      signedUrl: floorAssetPreviewProxyUrl(raster.source_asset_id),
      originalFilename: raster.original_filename,
      width: raster.width,
      height: raster.height,
      ...(rotation ? { rotation } : {}),
    };
  }
  if (!asset) return undefined;
  return {
    format: asset.format,
    signedUrl: await signer.signedAssetUrl(asset),
    originalFilename: row.thumbnail_asset_original_filename,
    width: row.thumbnail_asset_width,
    height: row.thumbnail_asset_height,
    ...(rotation ? { rotation } : {}),
  };
}

type PdfRasterThumbnail = {
  id: string;
  source_asset_id: string;
  kind: "raster";
  format: "jpeg";
  storage_path: string;
  original_filename: string;
  width: number;
  height: number;
};

export async function loadPdfRasterThumbnails(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: readonly ThumbnailAssetRow[],
) {
  const sourceAssetIds = [
    ...new Set(
      rows
        .filter(
          (row) =>
            row.file_format?.toLowerCase() === "pdf" &&
            row.thumbnail_asset_format?.toLowerCase() === "pdf" &&
            row.thumbnail_asset_id,
        )
        .map((row) => row.thumbnail_asset_id as string),
    ),
  ];
  const bySourceAssetId = new Map<string, PdfRasterThumbnail>();
  if (sourceAssetIds.length === 0) return bySourceAssetId;

  const { data, error } = await supabase
    .from("floor_assets")
    .select(
      "id,source_asset_id,kind,format,storage_path,original_filename,width,height",
    )
    .in("source_asset_id", sourceAssetIds)
    .eq("kind", "raster")
    .eq("format", "jpeg")
    .eq("original_filename", "first-page.jpg")
    .is("deleted_at", null);

  if (error) {
    console.error(
      "[getWalkthroughs:pdf-raster-thumbnails]",
      pgrErrorFields(error),
    );
    return bySourceAssetId;
  }

  for (const raw of data ?? []) {
    if (!isPdfRasterThumbnail(raw)) continue;
    bySourceAssetId.set(raw.source_asset_id, raw);
  }
  return bySourceAssetId;
}

async function loadLocks(
  walkthroughRows: Promise<HomeWalkthroughRows>,
): Promise<Map<string, WalkthroughLock> | null> {
  const { data, error, hasLock } = await walkthroughRows;
  if (error || !hasLock || !Array.isArray(data)) return null;
  const locks = new Map<string, WalkthroughLock>();
  for (const row of data as { id?: unknown }[]) {
    const lock = lockFromRow(row);
    if (lock && typeof row.id === "string") locks.set(row.id, lock);
  }
  return locks;
}

async function loadThumbnailRotations(
  walkthroughRows: Promise<HomeWalkthroughRows>,
  rows: WalkthroughHomeSummaryRow[],
) {
  const assetByWalkthroughId = new Map<string, string>();
  for (const row of rows) {
    if (row.thumbnail_asset_id) {
      assetByWalkthroughId.set(row.id, row.thumbnail_asset_id.toLowerCase());
    }
  }
  const rotations = new Map<string, PageRotationDegrees>();
  if (assetByWalkthroughId.size === 0) return rotations;

  const { data, error } = await walkthroughRows;

  if (error || !Array.isArray(data)) return rotations;

  for (const raw of data) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as { id?: unknown; page_order?: unknown };
    if (typeof record.id !== "string") continue;
    const assetId = assetByWalkthroughId.get(record.id);
    if (!assetId) continue;
    const order = parsePageOrder(record.page_order);
    if (!order?.length) continue;
    const pageOne = order.find(
      (entry) =>
        entry.assetId === assetId && entry.pageIndex === 0 && !entry.hidden,
    );
    if (pageOne?.rotation) {
      rotations.set(record.id, pageOne.rotation);
    }
  }
  return rotations;
}

function isPdfRasterThumbnail(value: unknown): value is PdfRasterThumbnail {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<PdfRasterThumbnail>;
  return (
    typeof row.id === "string" &&
    typeof row.source_asset_id === "string" &&
    row.kind === "raster" &&
    row.format === "jpeg" &&
    row.original_filename === "first-page.jpg" &&
    typeof row.storage_path === "string" &&
    typeof row.original_filename === "string" &&
    typeof row.width === "number" &&
    row.width > 0 &&
    typeof row.height === "number" &&
    row.height > 0
  );
}

export function thumbnailAssetFromRow(
  row: ThumbnailAssetRow,
): FloorAssetRecord | null {
  if (
    !row.thumbnail_asset_id ||
    !row.thumbnail_asset_kind ||
    !row.thumbnail_asset_format ||
    !row.thumbnail_asset_storage_path
  ) {
    return null;
  }

  return {
    id: row.thumbnail_asset_id,
    kind: row.thumbnail_asset_kind,
    format: row.thumbnail_asset_format,
    storage_path: row.thumbnail_asset_storage_path,
    original_filename: row.thumbnail_asset_original_filename ?? "",
    width: row.thumbnail_asset_width,
    height: row.thumbnail_asset_height,
  };
}

function numberOrZero(value: number | string | null) {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : 0;
}

function clampWalkthroughPageSize(value: number | null | undefined) {
  if (!Number.isFinite(value)) return DEFAULT_WALKTHROUGH_PAGE_SIZE;
  return Math.min(
    Math.max(Math.trunc(value ?? DEFAULT_WALKTHROUGH_PAGE_SIZE), 1),
    MAX_WALKTHROUGH_PAGE_SIZE,
  );
}

function emptyWalkthroughPage(): WalkthroughListPage {
  return {
    walkthroughs: [],
    pageInfo: { hasNextPage: false, nextCursor: null },
  };
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
