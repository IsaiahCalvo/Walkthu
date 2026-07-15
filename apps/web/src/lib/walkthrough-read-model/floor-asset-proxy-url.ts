import type { FloorAssetRecord } from "./types";

// Client-safe: this module must not import the server-side storage signer.
export function floorAssetFileVersion(storagePath: string) {
  // FNV-1a 32-bit. This is a stable cache version, not a security boundary.
  let hash = 0x811c9dc5;
  for (let index = 0; index < storagePath.length; index += 1) {
    hash ^= storagePath.charCodeAt(index);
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

export function floorAssetPreviewProxyUrl(sourceAssetId: string) {
  return `/api/floor-assets/${encodeURIComponent(sourceAssetId)}/preview`;
}

export function walkthroughFirstPagePreviewProxyUrl(walkthroughId: string) {
  return `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/first-page-preview`;
}
