import type { FloorAssetRecord } from "./types";

// Pure, client-safe helpers for the floor-asset PDF proxy URL. Kept in their own
// module (no server imports) so client components — e.g. the owner-only PDF
// export button — can build the proxy URL without dragging `next/headers` (via
// utils/supabase/server) into the browser bundle. `storage-urls.ts` re-exports
// these for existing server call sites.

// The floor-asset PDF proxy response is browser-cached for an hour (see
// app/api/floor-assets/[assetId]/file/route.ts). A replaced upload gets a new
// storage_path on the same asset row, so hashing the path into the URL keeps
// that long-lived cache safe: new bytes always mean a new URL.
export function floorAssetFileVersion(storagePath: string) {
  // FNV-1a 32-bit — tiny, stable, and dependency-free; this is a cache key,
  // not a security boundary.
  let hash = 0x811c9dc5;
  for (let i = 0; i < storagePath.length; i += 1) {
    hash ^= storagePath.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

export function floorAssetFileProxyUrl(
  asset: Pick<FloorAssetRecord, "id" | "storage_path">,
) {
  return `/api/floor-assets/${asset.id}/file?v=${floorAssetFileVersion(
    asset.storage_path,
  )}`;
}
