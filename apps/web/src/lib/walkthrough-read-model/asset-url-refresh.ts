import { inIdChunks } from "@/lib/in-id-chunks";
import type { createClient } from "@/utils/supabase/server";
import {
  createStorageUrlSigner,
  missingSignedStorageUrl,
  type SignedStorageUrl,
} from "./storage-urls";
import { signOwnerCategoryIcons } from "./owner-categories";
import type { FloorAssetRecord } from "./types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export const MAX_ASSET_URL_REFRESH_PATHS = 100;
/** A path is five times as long as an id, or more with a long file name. */
const PATHS_A_REQUEST = 30;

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
  storagePaths,
}: {
  supabase: SupabaseServerClient;
  walkthroughId: string;
  storagePaths: string[];
}): Promise<RefreshWalkthroughAssetUrlsResult> {
  const requestedPaths = uniqueNonEmptyStrings(storagePaths);
  if (requestedPaths.length === 0) return { urls: [] };

  const allowedPaths = await loadRefreshableAssetPaths({
    supabase,
    walkthroughId,
    storagePaths: requestedPaths,
  });
  const refreshablePaths = requestedPaths.filter((path) =>
    allowedPaths.has(path),
  );
  const signer = createStorageUrlSigner(supabase);
  const signedUrls = new Map(
    await Promise.all(
      refreshablePaths.map(async (storagePath) => [
        storagePath,
        allowedPaths.get(storagePath)?.format === "pdf"
          ? await signer.signedAssetUrlWithExpiry(
              allowedPaths.get(storagePath)!,
            )
          : await signer.signedMediaUrlWithExpiry(storagePath),
      ] as const),
    ),
  );

  // Icons of the owner's own Categories, which a guest can't read.
  const ownerIcons = await signOwnerCategoryIcons({
    supabase,
    walkthroughId,
    storagePaths: requestedPaths.filter((path) => !allowedPaths.has(path)),
  });

  return {
    urls: requestedPaths.map((storagePath) => ({
      storagePath,
      ...(signedUrls.get(storagePath) ?? ownerIcons.get(storagePath) ?? missingSignedStorageUrl()),
    })),
  };
}

async function loadRefreshableAssetPaths({
  supabase,
  walkthroughId,
  storagePaths,
}: {
  supabase: SupabaseServerClient;
  walkthroughId: string;
  storagePaths: string[];
}) {
  const [floorAssets, mediaAssets, nodeTypes] = await Promise.all([
    inIdChunks<FloorAssetRecord>(storagePaths, (paths) => supabase
      .from("floor_assets")
      .select(
        "id,kind,format,storage_path,original_filename,width,height",
      )
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .in("storage_path", paths), PATHS_A_REQUEST),
    inIdChunks<{ storage_path: string | null }>(storagePaths, (paths) => supabase
      .from("media_assets")
      .select("storage_path")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .in("storage_path", paths), PATHS_A_REQUEST),
    inIdChunks<{ icon_storage_path: string | null }>(storagePaths, (paths) => supabase
      .from("node_types")
      .select("icon_storage_path")
      .is("deleted_at", null)
      .or(`walkthrough_id.eq.${walkthroughId},walkthrough_id.is.null`)
      .in("icon_storage_path", paths), PATHS_A_REQUEST),
  ]);

  const allowedPaths = new Map<string, FloorAssetRecord | null>();
  for (const row of rowsOrEmpty<FloorAssetRecord>(floorAssets)) {
    if (row.storage_path) allowedPaths.set(row.storage_path, row);
  }
  for (const row of rowsOrEmpty<{ storage_path: string | null }>(mediaAssets)) {
    if (row.storage_path && !allowedPaths.has(row.storage_path)) {
      allowedPaths.set(row.storage_path, null);
    }
  }
  for (const row of rowsOrEmpty<{ icon_storage_path: string | null }>(
    nodeTypes,
  )) {
    if (row.icon_storage_path && !allowedPaths.has(row.icon_storage_path)) {
      allowedPaths.set(row.icon_storage_path, null);
    }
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
