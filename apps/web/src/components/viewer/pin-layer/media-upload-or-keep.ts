import type { Dispatch } from "react";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { asOnlySender, BUSY } from "@/lib/one-sender";
import { dropPendingMedia, keepPendingMedia, listPendingMedia, noteLeftAsset, uploadsInFlight } from "@/lib/pending-media";
import { uploadPinMedia } from "@/lib/pin-media";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { MediaRecord } from "@/lib/walkthroughs";
import type { PinLayerAction } from "./pin-state";
import { isUnsavedNodeId } from "./smart-delete-behavior";
import { sendWaitingAudio } from "./audio-upload-or-keep";

export const WAITING_TO_UPLOAD = "Waiting to upload. It goes up when the connection is back.";

type Kind = "photo" | "video";

type Outcome =
  | { state: "uploaded"; record: MediaRecord }
  | { state: "offline"; leftAssetId?: string }
  | { state: "refused"; reason: string };

async function tryUpload(
  localId: string,
  nodeId: string,
  file: File,
  kind: Kind,
  resumeAssetId?: string,
  fromMediaId?: string,
): Promise<Outcome> {
  // A Node placed offline has no saved id yet: its files wait for it.
  if (isUnsavedNodeId(nodeId)) return { state: "offline", leftAssetId: resumeAssetId };
  let result: Awaited<ReturnType<typeof uploadPinMedia>>;
  try {
    result = await uploadPinMedia({
      nodeId,
      file,
      onAsset: (assetId) => void noteLeftAsset(localId, assetId),
      ...(resumeAssetId ? { resumeAssetId } : {}),
      ...(fromMediaId ? { fromMediaId } : {}),
    });
  } catch {
    return { state: "offline" };
  }
  if (!result.ok) {
    // A stall or a busy server too, not only no connection: try again later.
    if (result.transient) return { state: "offline", leftAssetId: result.leftAssetId };
    return { state: "refused", reason: result.reason };
  }
  const url = await getSignedReadUrlForMediaAssetAction({ mediaAssetId: result.mediaAssetId }).catch(() => null);
  return {
    state: "uploaded",
    record: {
      id: result.mediaAssetId,
      kind,
      node_id: nodeId,
      captured_at_ms: result.capturedAtMs ?? Date.now(),
      storage_path: "",
      created_during_recording_id: result.createdDuringRecordingId,
      createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
      // Uploaded but the link couldn't be fetched: the next open shows it.
      signedUrl: url && url.ok ? url.signedReadUrl : null,
    },
  };
}

function confirm(
  dispatch: Dispatch<PinLayerAction>,
  walkthroughId: string,
  nodeId: string,
  localId: string,
  record: MediaRecord,
) {
  dispatch({ type: "MEDIA_UPLOAD_CONFIRMED", pinId: nodeId, localId, record });
  dispatchWalkthroughEvent("walkthrough.media.confirmed", {
    walkthroughId,
    nodeId,
    mediaId: record.id,
    kind: record.kind as Kind,
    counted: true,
  });
}

function fail(
  dispatch: Dispatch<PinLayerAction>,
  walkthroughId: string,
  nodeId: string,
  localId: string,
  kind: Kind,
  reason: string,
) {
  dispatch({ type: "MEDIA_UPLOAD_FAILED", pinId: nodeId, localId, error: reason });
  dispatchWalkthroughEvent("walkthrough.media.failed", {
    walkthroughId,
    nodeId,
    localId,
    kind,
    counted: true,
  });
}

/**
 * Uploads a picked photo or video. With no connection it is kept on this
 * device and shown as waiting (KAL-688); usePendingMedia sends it later.
 * Gives back the photo once it is up, else null.
 */
export async function uploadOrKeepMedia({
  dispatch,
  walkthroughId,
  nodeId,
  localId,
  file,
  kind,
}: {
  dispatch: Dispatch<PinLayerAction>;
  walkthroughId: string;
  nodeId: string;
  localId: string;
  file: File;
  kind: Kind;
}): Promise<MediaRecord | null> {
  const settle = isDeviceWalkthrough(walkthroughId)
    ? () => {}
    : uploadsInFlight.track(localId, { localId, walkthroughId, nodeId, kind, file });
  const outcome = await tryUpload(localId, nodeId, file, kind);
  settle(outcome.state === "offline" ? "kept" : "done");
  if (outcome.state === "uploaded") {
    confirm(dispatch, walkthroughId, nodeId, localId, outcome.record);
    return outcome.record;
  }
  if (
    outcome.state === "offline" &&
    !isDeviceWalkthrough(walkthroughId) &&
    (await keepPendingMedia({ localId, walkthroughId, nodeId, kind, file, leftAssetId: outcome.leftAssetId }))
  ) {
    dispatch({ type: "MEDIA_UPLOAD_WAITING", pinId: nodeId, localId });
    return null;
  }
  fail(
    dispatch,
    walkthroughId,
    nodeId,
    localId,
    kind,
    outcome.state === "refused" ? outcome.reason : "Upload failed. Check your connection.",
  );
  return null;
}

const running = new Map<string, Promise<number>>();
/** The one run asked for while another was going: it starts when that one ends. */
const behind = new Map<string, Promise<number>>();

/** Uploads every file waiting for a walkthrough, oldest first. */
export function flushPendingMedia(
  walkthroughId: string,
  dispatch: Dispatch<PinLayerAction>,
): Promise<number> {
  const current = running.get(walkthroughId);
  if (current) {
    // A file that became ready after the run read its list (its Node was just
    // saved) goes right behind it, not at the next look.
    if (!behind.has(walkthroughId)) {
      behind.set(
        walkthroughId,
        current
          .catch(() => 0)
          .then((sent) => {
            behind.delete(walkthroughId);
            return flushPendingMedia(walkthroughId, dispatch).then((more) => sent + more);
          }),
      );
    }
    return behind.get(walkthroughId)!;
  }
  // One tab at a time, or the same photo goes up twice.
  const run = asOnlySender(`media:${walkthroughId}`, async () => {
    let sent = 0;
    for (const media of await listPendingMedia(walkthroughId)) {
      // Walkthrough-wide files go through global-media-outbox.ts.
      if (!media.nodeId || isUnsavedNodeId(media.nodeId)) continue;
      const nodeId = media.nodeId;
      if (media.kind === "audio") {
        const outcome = await sendWaitingAudio(media, nodeId, dispatch);
        if (outcome === "offline") break;
        if (outcome === "uploaded") sent += 1;
        continue;
      }
      dispatch({ type: "MEDIA_UPLOAD_RETRY", pinId: nodeId, localId: media.localId });
      // It keeps the id a job file made here meanwhile gave it (walk-on-device.ts).
      const outcome = await tryUpload(media.localId, nodeId, media.file, media.kind, media.leftAssetId, media.localId);
      if (outcome.state === "offline") {
        await noteLeftAsset(media.localId, outcome.leftAssetId);
        dispatch({ type: "MEDIA_UPLOAD_WAITING", pinId: nodeId, localId: media.localId });
        break;
      }
      await dropPendingMedia(media.localId);
      if (outcome.state === "uploaded") {
        confirm(dispatch, walkthroughId, nodeId, media.localId, outcome.record);
        sent += 1;
      } else {
        fail(dispatch, walkthroughId, nodeId, media.localId, media.kind, outcome.reason);
      }
    }
    return sent;
  })
    .then((sent) => (sent === BUSY ? 0 : sent))
    .finally(() => running.delete(walkthroughId));
  running.set(walkthroughId, run);
  return run;
}
