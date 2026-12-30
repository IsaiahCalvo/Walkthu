import {
  readDeviceCacheEntry,
  writeDeviceCacheEntry,
  type DeviceCacheEnv,
} from "./device-cache-db";
import { getDeviceCacheOwner } from "./device-cache-owner";
import type { PdfDeviceCacheKey } from "./pdf-byte-cache";

export const PAGE_PREVIEW_CACHE_BUDGET_BYTES = 60 * 1024 * 1024;
/** Bump when the rail preview size or encoding changes. */
const PAGE_PREVIEW_FORMAT = "v1";

export type CachedPagePreview = {
  src: string;
  width: number;
  height: number;
};

/**
 * `rail` names the picture drawn at the size the Pages panel shows it, so its
 * thin lines stay solid, and says for how many dots per px (a sharper screen
 * has its own); `unmarked` that one without the PDF's own marks.
 */
export type PagePreviewKey = PdfDeviceCacheKey & { rail?: number; unmarked?: boolean };

function entryKey(key: PagePreviewKey, pageIndex: number) {
  return `${key.assetId}|${key.storagePath}|${pageIndex}|${PAGE_PREVIEW_FORMAT}${key.rail ? `|rail3@${key.rail}` : ""}${key.unmarked ? "|unmarked" : ""}`;
}

function isPreview(value: unknown): value is CachedPagePreview {
  if (!value || typeof value !== "object") return false;
  const preview = value as CachedPagePreview;
  return (
    typeof preview.src === "string" &&
    preview.src.startsWith("data:image/") &&
    preview.width > 0 &&
    preview.height > 0
  );
}

export async function loadCachedPagePreview(
  key: PagePreviewKey,
  pageIndex: number,
  env?: DeviceCacheEnv,
): Promise<CachedPagePreview | null> {
  try {
    const owner = await getDeviceCacheOwner(env);
    if (!owner) return null;
    const stored = await readDeviceCacheEntry<CachedPagePreview>(
      "pagePreviews",
      owner,
      entryKey(key, pageIndex),
      env,
    );
    return isPreview(stored) ? stored : null;
  } catch {
    return null;
  }
}

export async function storePagePreview(
  key: PagePreviewKey,
  pageIndex: number,
  preview: CachedPagePreview,
  env?: DeviceCacheEnv,
): Promise<boolean> {
  try {
    if (!isPreview(preview)) return false;
    const owner = await getDeviceCacheOwner(env);
    if (!owner) return false;
    return await writeDeviceCacheEntry(
      "pagePreviews",
      owner,
      entryKey(key, pageIndex),
      { src: preview.src, width: preview.width, height: preview.height },
      preview.src.length,
      PAGE_PREVIEW_CACHE_BUDGET_BYTES,
      env,
    );
  } catch {
    return false;
  }
}
