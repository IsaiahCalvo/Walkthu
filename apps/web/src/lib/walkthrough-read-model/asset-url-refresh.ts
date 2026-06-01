import type { createClient } from "@/utils/supabase/server";
import {
  createStorageUrlSigner,
  missingSignedStorageUrl,
  type SignedStorageUrl,
} from "./storage-urls";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export const MAX_ASSET_URL_REFRESH_PATHS = 100;

export type RefreshedAssetUrl = SignedStorageUrl & {
  storagePath: string;
};

export type RefreshWalkthroughAssetUrlsResult = {
  urls: RefreshedAssetUrl[];
};

export function parseAssetUrlRefreshBody(
  body: unknown,
):
  | { ok: true; storagePaths: string[] }
  | { ok: false; status: number; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, status: 400, error: "Invalid request body" };
  }

  const storagePaths = (body as { storagePaths?: unknown }).storagePaths;
  if (!Array.isArray(storagePaths)) {
    return { ok: false, status: 400, error: "Invalid storagePaths" };
  }

  if (storagePaths.length > MAX_ASSET_URL_REFRESH_PATHS) {
    return { ok: false, status: 400, error: "Too many storagePaths" };
  }

  const uniquePaths: string[] = [];
  const seen = new Set<string>();
  for (const storagePath of storagePaths) {
    if (typeof storagePath !== "string" || storagePath.length === 0) {
      return { ok: false, status: 400, error: "Invalid storagePath" };
    }
    if (seen.has(storagePath)) continue;
    seen.add(storagePath);
    uniquePaths.push(storagePath);
  }

  return { ok: true, storagePaths: uniquePaths };
}

export async function refreshWalkthroughAssetUrls({
  supabase,
  walkthroughId,
  ownerId,
  storagePaths,
}: {
  supabase: SupabaseServerClient;
  walkthroughId: string;
  ownerId: string;
  storagePaths: string[];
}): Promise<RefreshWalkthroughAssetUrlsResult> {
  const requestedPaths = uniqueNonEmptyStrings(storagePaths);
  if (requestedPaths.length === 0) return { urls: [] };

  const allowedPaths = await loadRefreshableAssetPaths({
    supabase,
    walkthroughId,
    ownerId,
    storagePaths: requestedPaths,
  });
  const refreshablePaths = requestedPaths.filter((path) =>
    allowedPaths.has(path),
  );
  const signedUrls = await createStorageUrlSigner(supabase).signedMediaUrlsWithExpiry(
    refreshablePaths,
  );

  return {
    urls: requestedPaths.map((storagePath) => ({
      storagePath,
      ...(signedUrls.get(storagePath) ?? missingSignedStorageUrl()),
    })),
  };
}

async function loadRefreshableAssetPaths({
  supabase,
  walkthroughId,
  ownerId,
  storagePaths,
}: {
  supabase: SupabaseServerClient;
  walkthroughId: string;
  ownerId: string;
  storagePaths: string[];
}) {
  const [floorAssets, mediaAssets, nodeTypes] = await Promise.all([
    supabase
      .from("floor_assets")
      .select("storage_path")
      .eq("walkthrough_id", walkthroughId)
      .eq("owner_id", ownerId)
      .is("deleted_at", null)
      .in("storage_path", storagePaths),
    supabase
      .from("media_assets")
      .select("storage_path")
      .eq("walkthrough_id", walkthroughId)
      .eq("owner_id", ownerId)
      .is("deleted_at", null)
      .in("storage_path", storagePaths),
    supabase
      .from("node_types")
      .select("icon_storage_path")
      .eq("owner_id", ownerId)
      .is("deleted_at", null)
      .or(`walkthrough_id.eq.${walkthroughId},walkthrough_id.is.null`)
      .in("icon_storage_path", storagePaths),
  ]);

  const allowedPaths = new Set<string>();
  for (const row of rowsOrEmpty<{ storage_path: string | null }>(floorAssets)) {
    if (row.storage_path) allowedPaths.add(row.storage_path);
  }
  for (const row of rowsOrEmpty<{ storage_path: string | null }>(mediaAssets)) {
    if (row.storage_path) allowedPaths.add(row.storage_path);
  }
  for (const row of rowsOrEmpty<{ icon_storage_path: string | null }>(
    nodeTypes,
  )) {
    if (row.icon_storage_path) allowedPaths.add(row.icon_storage_path);
  }
  return allowedPaths;
}

function rowsOrEmpty<T>(result: { data: unknown; error?: unknown }): T[] {
  if (result.error || !Array.isArray(result.data)) return [];
  return result.data as T[];
}

function uniqueNonEmptyStrings(values: string[]) {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    unique.push(value);
  }
  return unique;
}
