import { addCounts, oneRunAtATime } from "@/lib/one-run";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { asOnlySender, BUSY } from "@/lib/one-sender";
import {
  dropPendingMedia,
  keepPendingMedia,
  listPendingMedia,
  noteLeftAsset,
  uploadsInFlight,
  type PendingMedia,
} from "@/lib/pending-media";
import { uploadWalkthroughMedia } from "@/lib/pin-media";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { MediaRecord } from "@/lib/walkthroughs";

/**
 * Photos and videos for the whole walkthrough (right-rail Media tab) added
 * with no connection (KAL-696).
 *
 * Intended UX: the file shows in the Media tab at once, marked "Waiting to
 * upload", stays after a reload, and uploads by itself when the connection is
 * back, even while the Media tab is closed (use-pending-nodes.ts flushes it).
 *
 * The tab unmounts when another tab is picked, so what this page uploaded or
 * deleted since the walkthrough loaded is kept here too, and the tab shows it
 * again when it opens.
 */

type Kind = "photo" | "video";

export type GlobalUploadOutcome =
  | { state: "uploaded"; record: MediaRecord }
  | { state: "offline"; leftAssetId?: string }
  | { state: "refused"; reason: string };

export type GlobalMediaSettled =
  | { localId: string; state: "uploaded"; record: MediaRecord }
  | { localId: string; state: "refused"; reason: string };

export type GlobalMediaEnv = {
  upload: typeof uploadWalkthroughMedia;
  signedUrl: typeof getSignedReadUrlForMediaAssetAction;
};

const DEFAULT_ENV: GlobalMediaEnv = {
  upload: uploadWalkthroughMedia,
  signedUrl: getSignedReadUrlForMediaAssetAction,
};

const uploadedThisPage = new Map<string, MediaRecord[]>();
const deletedThisPage = new Map<string, Set<string>>();
const listeners = new Set<(walkthroughId: string, settled: GlobalMediaSettled) => void>();
let visibilityListening = false;

/** Walkthrough-wide files this page uploaded since the walkthrough loaded. */
export function uploadedGlobalMedia(walkthroughId: string): MediaRecord[] {
  return uploadedThisPage.get(walkthroughId) ?? [];
}

export function rememberUploadedGlobalMedia(walkthroughId: string, record: MediaRecord) {
  const known = uploadedGlobalMedia(walkthroughId);
  if (known.some((item) => item.id === record.id)) return;
  uploadedThisPage.set(walkthroughId, [...known, record]);
}

/** Walkthrough-wide files this page deleted (and undo has not brought back). */
export function deletedGlobalMediaIds(walkthroughId: string): Set<string> {
  listenForVisibility();
  return new Set(deletedThisPage.get(walkthroughId) ?? []);
}

export function rememberGlobalMediaVisibility(walkthroughId: string, mediaId: string, deleted: boolean) {
  const ids = deletedThisPage.get(walkthroughId) ?? new Set<string>();
  if (deleted) ids.add(mediaId);
  else ids.delete(mediaId);
  deletedThisPage.set(walkthroughId, ids);
}

// Undo/redo of a delete can run while the Media tab is closed.
function listenForVisibility() {
  if (visibilityListening || typeof window === "undefined") return;
  visibilityListening = true;
  addWalkthroughEventListener("walkthrough.globalMedia.visibility", ({ detail }) => {
    if (detail) rememberGlobalMediaVisibility(detail.walkthroughId, detail.mediaId, detail.deleted);
  });
}

export function onGlobalMediaSettled(
  listener: (walkthroughId: string, settled: GlobalMediaSettled) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function settle(walkthroughId: string, settled: GlobalMediaSettled) {
  if (settled.state === "uploaded") rememberUploadedGlobalMedia(walkthroughId, settled.record);
  for (const listener of listeners) listener(walkthroughId, settled);
}

export async function tryGlobalUpload(
  walkthroughId: string,
  file: File,
  kind: Kind,
  env: GlobalMediaEnv = DEFAULT_ENV,
  resumeAssetId?: string,
  localId?: string,
): Promise<GlobalUploadOutcome> {
  let result: Awaited<ReturnType<typeof uploadWalkthroughMedia>>;
  try {
    result = await env.upload({
      walkthroughId,
      file,
      ...(localId ? { onAsset: (assetId: string) => void noteLeftAsset(localId, assetId) } : {}),
      ...(resumeAssetId ? { resumeAssetId } : {}),
    });
  } catch {
    return { state: "offline" };
  }
  if (!result.ok) {
    // A stall or a busy server too, not only no connection: try again later.
    if (result.transient) return { state: "offline", leftAssetId: result.leftAssetId };
    return { state: "refused", reason: result.reason };
  }
  const url = await env.signedUrl({ mediaAssetId: result.mediaAssetId }).catch(() => null);
  return {
    state: "uploaded",
    record: {
      id: result.mediaAssetId,
      kind,
      node_id: null,
      captured_at_ms: Date.now(),
      storage_path: "",
      created_during_recording_id: result.createdDuringRecordingId,
      createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
      // Uploaded but the link couldn't be fetched: the next open shows it.
      signedUrl: url && url.ok ? url.signedReadUrl : null,
    },
  };
}

/**
 * Uploads a picked file. With no connection it is kept on this device and
 * the result is "waiting"; flushPendingGlobalMedia sends it later.
 */
export async function uploadOrKeepGlobalMedia(
  {
    walkthroughId,
    localId,
    file,
    kind,
  }: { walkthroughId: string; localId: string; file: File; kind: Kind },
  env: GlobalMediaEnv = DEFAULT_ENV,
): Promise<{ state: "uploaded"; record: MediaRecord } | { state: "waiting" } | { state: "refused"; reason: string }> {
  const settle = isDeviceWalkthrough(walkthroughId)
    ? () => {}
    : uploadsInFlight.track(localId, { localId, walkthroughId, nodeId: null, kind, file });
  const outcome = await tryGlobalUpload(walkthroughId, file, kind, env, undefined, localId);
  settle(outcome.state === "offline" ? "kept" : "done");
  if (outcome.state !== "offline") return outcome;
  if (
    !isDeviceWalkthrough(walkthroughId) &&
    (await keepPendingMedia({ localId, walkthroughId, nodeId: null, kind, file, leftAssetId: outcome.leftAssetId }))
  ) {
    return { state: "waiting" };
  }
  return { state: "refused", reason: "Upload failed. Check your connection." };
}

/** Walkthrough-wide files waiting on this device, oldest first. */
export async function listPendingGlobalMedia(walkthroughId: string): Promise<PendingMedia[]> {
  return (await listPendingMedia(walkthroughId)).filter((media) => media.nodeId === null);
}

const oneRun = oneRunAtATime(addCounts);

/** Uploads every walkthrough-wide file waiting on this device. Resolves with how many went up. */
export function flushPendingGlobalMedia(
  walkthroughId: string,
  env: GlobalMediaEnv = DEFAULT_ENV,
): Promise<number> {
  // One tab at a time, or the same photo goes up twice.
  return oneRun(walkthroughId, () => asOnlySender(`global-media:${walkthroughId}`, async () => {
    let sent = 0;
    for (const media of await listPendingGlobalMedia(walkthroughId)) {
      if (media.kind === "audio") continue; // Audio belongs to a Node.
      const outcome = await tryGlobalUpload(walkthroughId, media.file, media.kind, env, media.leftAssetId, media.localId);
      if (outcome.state === "offline") {
        await noteLeftAsset(media.localId, outcome.leftAssetId);
        break;
      }
      await dropPendingMedia(media.localId);
      if (outcome.state === "uploaded") {
        sent += 1;
        settle(walkthroughId, { localId: media.localId, state: "uploaded", record: outcome.record });
      } else {
        settle(walkthroughId, { localId: media.localId, state: "refused", reason: outcome.reason });
      }
    }
    return sent;
  })
    .then((sent) => (sent === BUSY ? 0 : sent)));
}
