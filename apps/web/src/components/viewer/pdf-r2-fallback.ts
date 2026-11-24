import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";

// The server may hand the viewer a short-lived link to the PDF's Cloudflare R2
// copy (KAL-547). If that copy is gone, R2 answers 404 and the plan would stay
// blank. The original always sits in Supabase Storage, so the viewer opens it
// through the app's own file route instead and tells the server the copy is
// missing (api/floor-assets/[assetId]/r2-miss), which makes the next open copy
// it again.

const R2_HOST_SUFFIX = ".r2.cloudflarestorage.com";

export function isR2Link(url: string) {
  try {
    return new URL(url).hostname.endsWith(R2_HOST_SUFFIX);
  } catch {
    return false;
  }
}

/** The app-route URL to try after an R2 link failed, or null for any other link. */
export function pdfFallbackFileUrl(
  failedUrl: string,
  assetId: string,
  storagePath: string | null,
) {
  if (!assetId || !isR2Link(failedUrl)) return null;
  return floorAssetFileProxyUrl({
    id: assetId,
    storage_path: storagePath ?? assetId,
  });
}

export function reportMissingR2Copy(
  assetId: string,
  fetchImpl: typeof fetch = fetch,
) {
  void fetchImpl(`/api/floor-assets/${encodeURIComponent(assetId)}/r2-miss`, {
    method: "POST",
    keepalive: true,
  }).catch(() => {
    // Only a hint for the server; the fallback load does not depend on it.
  });
}
