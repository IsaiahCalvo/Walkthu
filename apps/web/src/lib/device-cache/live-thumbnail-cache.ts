import {
  readDeviceCacheEntry,
  writeDeviceCacheEntry,
  type DeviceCacheEnv,
} from "./device-cache-db";
import { getDeviceCacheOwner } from "./device-cache-owner";

/**
 * Home card pictures with nodes and markup, made by the open viewer
 * (Survey's useDocumentThumbnailCapture idea). Kept on this device only:
 * the server's first-page preview stays the shared, attested fallback.
 */
export const LIVE_THUMBNAIL_CACHE_BUDGET_BYTES = 30 * 1024 * 1024;
export const LIVE_THUMBNAIL_CHANGED_EVENT = "walkthru:live-thumbnail-changed";
const CHANNEL_NAME = "walkthru-live-thumbnails";

export type LiveThumbnail = {
  src: string;
  width: number;
  height: number;
  /** Clockwise view turn baked into `src` (0 when upright). */
  rotation?: 0 | 90 | 180 | 270;
  /** Hash of what was drawn; an unchanged page is not captured again. */
  signature: string;
  capturedAt: number;
};

function isLiveThumbnail(value: unknown): value is LiveThumbnail {
  if (!value || typeof value !== "object") return false;
  const thumb = value as LiveThumbnail;
  return (
    typeof thumb.src === "string" &&
    thumb.src.startsWith("data:image/") &&
    thumb.width > 0 &&
    thumb.height > 0 &&
    typeof thumb.signature === "string"
  );
}

export async function loadLiveThumbnail(
  walkthroughId: string,
  env?: DeviceCacheEnv,
): Promise<LiveThumbnail | null> {
  try {
    const owner = await getDeviceCacheOwner(env);
    if (!owner) return null;
    const stored = await readDeviceCacheEntry<LiveThumbnail>(
      "liveThumbnails",
      owner,
      walkthroughId,
      env,
    );
    return isLiveThumbnail(stored) ? stored : null;
  } catch {
    return null;
  }
}

export async function storeLiveThumbnail(
  walkthroughId: string,
  thumbnail: LiveThumbnail,
  env?: DeviceCacheEnv,
): Promise<boolean> {
  try {
    if (!isLiveThumbnail(thumbnail)) return false;
    const owner = await getDeviceCacheOwner(env);
    if (!owner) return false;
    const stored = await writeDeviceCacheEntry(
      "liveThumbnails",
      owner,
      walkthroughId,
      thumbnail,
      thumbnail.src.length,
      LIVE_THUMBNAIL_CACHE_BUDGET_BYTES,
      env,
    );
    if (stored) announceLiveThumbnail(walkthroughId);
    return stored;
  } catch {
    return false;
  }
}

export async function copyLiveThumbnail(
  sourceWalkthroughId: string,
  targetWalkthroughId: string,
  env?: DeviceCacheEnv,
): Promise<boolean> {
  const existing = await loadLiveThumbnail(sourceWalkthroughId, env);
  if (!existing) return false;
  return storeLiveThumbnail(
    targetWalkthroughId,
    { ...existing, capturedAt: Date.now() },
    env,
  );
}

function announceLiveThumbnail(walkthroughId: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(LIVE_THUMBNAIL_CHANGED_EVENT, { detail: { walkthroughId } }),
  );
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ walkthroughId });
    channel.close();
  } catch {
    // Other tabs pick the picture up on their next load.
  }
}

/** Calls back with the walkthrough id whenever any tab stores a new picture. */
export function onLiveThumbnailChanged(callback: (walkthroughId: string) => void) {
  if (typeof window === "undefined") return () => {};
  const onLocal = (event: Event) => {
    const id = (event as CustomEvent<{ walkthroughId?: string }>).detail?.walkthroughId;
    if (typeof id === "string") callback(id);
  };
  window.addEventListener(LIVE_THUMBNAIL_CHANGED_EVENT, onLocal);
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<{ walkthroughId?: string }>) => {
      if (typeof event.data?.walkthroughId === "string") {
        callback(event.data.walkthroughId);
      }
    };
  } catch {
    channel = null;
  }
  return () => {
    window.removeEventListener(LIVE_THUMBNAIL_CHANGED_EVENT, onLocal);
    channel?.close();
  };
}
