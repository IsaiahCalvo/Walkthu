import {
  readDeviceCacheEntry,
  writeDeviceCacheEntry,
  type DeviceCacheEnv,
} from "./device-cache-db";
import { getDeviceCacheOwner } from "./device-cache-owner";
import { PAGE_PREVIEW_CACHE_BUDGET_BYTES } from "./page-preview-cache";

/**
 * Home's first-page pictures of a document's plan, kept on this device by the
 * document's id (Survey's thumbnailStore, KAL-907), so a reload draws them
 * without downloading or rendering the plan again. `stamp` names the file the
 * picture was made from; a picture of an older file is redrawn.
 */
export type HomeThumb = {
  src: string;
  width: number;
  height: number;
  stamp: string;
};

/** Bump when the picture's size or encoding changes. */
const HOME_THUMB_FORMAT = "v1";

function entryKey(walkthroughId: string) {
  return `home-thumb|${walkthroughId}|${HOME_THUMB_FORMAT}`;
}

function isHomeThumb(value: unknown): value is HomeThumb {
  if (!value || typeof value !== "object") return false;
  const thumb = value as HomeThumb;
  return (
    typeof thumb.src === "string" &&
    thumb.src.startsWith("data:image/") &&
    thumb.width > 0 &&
    thumb.height > 0 &&
    typeof thumb.stamp === "string"
  );
}

export async function loadHomeThumb(
  walkthroughId: string,
  env?: DeviceCacheEnv,
): Promise<HomeThumb | null> {
  try {
    const owner = await getDeviceCacheOwner(env);
    if (!owner) return null;
    const stored = await readDeviceCacheEntry<HomeThumb>(
      "pagePreviews",
      owner,
      entryKey(walkthroughId),
      env,
    );
    return isHomeThumb(stored) ? stored : null;
  } catch {
    return null;
  }
}

export async function storeHomeThumb(
  walkthroughId: string,
  thumb: HomeThumb,
  env?: DeviceCacheEnv,
): Promise<boolean> {
  try {
    if (!isHomeThumb(thumb)) return false;
    const owner = await getDeviceCacheOwner(env);
    if (!owner) return false;
    return await writeDeviceCacheEntry(
      "pagePreviews",
      owner,
      entryKey(walkthroughId),
      thumb,
      thumb.src.length,
      PAGE_PREVIEW_CACHE_BUDGET_BYTES,
      env,
    );
  } catch {
    return false;
  }
}
