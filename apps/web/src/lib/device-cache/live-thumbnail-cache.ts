import {
  deleteDeviceCacheEntry,
  readDeviceCacheEntry,
  writeDeviceCacheEntry,
  type DeviceCacheEnv,
} from "./device-cache-db";
import { getDeviceCacheOwner } from "./device-cache-owner";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";

/**
 * Home card pictures with nodes and markup, made by the open viewer
 * (Survey's useDocumentThumbnailCapture idea). Kept on this device only:
 * the server's first-page preview stays the shared, attested fallback.
 */
export const LIVE_THUMBNAIL_CACHE_BUDGET_BYTES = 30 * 1024 * 1024;
export const LIVE_THUMBNAIL_CHANGED_EVENT = "walkthru:live-thumbnail-changed";
/** Who the pictures of a no-account file belong to: this device. A sign-in
 * drops them with everything else that is not the account's. */
const DEVICE_OWNER = "device";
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
    // Only device files are ever stored without an account (below), so this
    // finds nothing for a public share link.
    const owner = (await getDeviceCacheOwner(env)) ?? DEVICE_OWNER;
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
    const owner =
      (await getDeviceCacheOwner(env)) ??
      (isDeviceWalkthrough(walkthroughId) ? DEVICE_OWNER : null);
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

/** Drops the picture of a file that was deleted from this device. */
export async function removeLiveThumbnail(
  walkthroughId: string,
  env?: DeviceCacheEnv,
): Promise<void> {
  await deleteDeviceCacheEntry("liveThumbnails", walkthroughId, env).catch(() => {});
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

const heard = new Set<(walkthroughId: string) => void>();
let stopHearing: (() => void) | null = null;

/** Calls back with the walkthrough id whenever any tab stores a new picture. */
export function onLiveThumbnailChanged(callback: (walkthroughId: string) => void) {
  if (typeof window === "undefined") return () => {};
  // One line to the other tabs for all of Home's rows: a line each took a
  // fifth of a second to open and shut again with 1,000 files.
  const own = (walkthroughId: string) => callback(walkthroughId);
  heard.add(own);
  stopHearing ??= hearLiveThumbnails((id) => {
    for (const tell of [...heard]) tell(id);
  });
  return () => {
    heard.delete(own);
    if (heard.size > 0) return;
    stopHearing?.();
    stopHearing = null;
  };
}

function hearLiveThumbnails(callback: (walkthroughId: string) => void) {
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
