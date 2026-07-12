import { createClient } from "@/utils/supabase/server";
import { pgrErrorFields } from "./errors";
import { createStorageUrlSigner } from "./storage-urls";
import type { FloorAssetRecord, WalkthroughSummary } from "./types";

export const DEFAULT_WALKTHROUGH_PAGE_SIZE = 24;
export const MAX_WALKTHROUGH_PAGE_SIZE = 100;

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
  const { data: summaries, error } = await supabase.rpc(
    "get_walkthrough_home_summary",
    {
      p_limit: rpcLimit,
      p_before_updated_at: cursor?.updatedAt ?? null,
      p_before_id: cursor?.id ?? null,
    },
  );

  if (error) {
    console.error("[getWalkthroughs:summary]", pgrErrorFields(error));
    return emptyWalkthroughPage();
  }

  const rows = (summaries as WalkthroughHomeSummaryRow[] | null) ?? [];
  if (rows.length === 0) return emptyWalkthroughPage();

  const pageRows = rows.slice(0, limit);
  const hasNextPage = rows.length > limit;
  const lastRow = pageRows.at(-1);

  let storageUrlSigner: ReturnType<typeof createStorageUrlSigner> | null = null;
  async function signedThumbnailUrl(asset: FloorAssetRecord) {
    if (asset.format.toLowerCase() === "pdf") return null;
    storageUrlSigner ??= createStorageUrlSigner(supabase);
    return storageUrlSigner.signedAssetUrl(asset);
  }

  const walkthroughs = await Promise.all(
    pageRows.map(async (w) => {
      const thumbnailAsset = thumbnailAssetFromRow(w);
      return {
        id: w.id,
        name: w.name,
        address: w.address,
        status: w.status,
        updated_at: w.updated_at,
        owner_id: w.owner_id,
        thumbnail: thumbnailAsset
          ? {
              format: thumbnailAsset.format,
              signedUrl: await signedThumbnailUrl(thumbnailAsset),
              originalFilename: w.thumbnail_asset_original_filename,
              width: w.thumbnail_asset_width,
              height: w.thumbnail_asset_height,
            }
          : undefined,
        stats: {
          floors: numberOrZero(w.floors_count),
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

  return {
    ok: true,
    options: {
      limit: clampWalkthroughPageSize(limit),
      cursor:
        beforeUpdatedAt && beforeId
          ? { updatedAt: beforeUpdatedAt, id: beforeId }
          : null,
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

function thumbnailAssetFromRow(
  row: WalkthroughHomeSummaryRow,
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
