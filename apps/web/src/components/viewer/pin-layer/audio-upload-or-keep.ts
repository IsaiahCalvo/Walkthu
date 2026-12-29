import type { Dispatch } from "react";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { dropPendingMedia, keepPendingMedia, uploadsInFlight, type PendingMedia } from "@/lib/pending-media";
import { audioRefusal, normalizeAudioMime, uploadPinAudio, type UploadPinAudioArgs } from "@/lib/pin-audio";
import type { PinLayerAction } from "./pin-state";
import { showUploadedAudio } from "./show-uploaded-audio";
import { isUnsavedNodeId } from "./smart-delete-behavior";

export type AudioClip = UploadPinAudioArgs & { capturedAtMs: number };

export type AudioOutcome =
  | { state: "uploaded"; audioId: string; /** Saved, but it can't be shown yet. */ notShown?: string }
  | { state: "kept" }
  | { state: "failed"; reason: string };

const OFFLINE = {
  ok: false as const,
  reason: "We couldn’t reach Walkthru. Check your connection and try again.",
  code: "transport" as const,
  transient: true,
};

/**
 * Puts a clip on its Node. With no connection it stays on this device, as a
 * photo does, and plays from here until flushPendingMedia sends it: what a
 * person said into the Node was lost when the page closed (KAL-1017).
 */
export async function uploadOrKeepAudio({
  dispatch,
  walkthroughId,
  clip: { capturedAtMs, ...clip },
  localId = `audio-${clip.nodeId}-${capturedAtMs}-${Math.random().toString(36).slice(2, 8)}`,
}: {
  dispatch?: Dispatch<PinLayerAction>;
  walkthroughId?: string;
  clip: AudioClip;
  localId?: string;
}): Promise<AudioOutcome> {
  // A Node placed offline has no saved id yet: its clips wait for it.
  const waiting =
    dispatch && walkthroughId && !isDeviceWalkthrough(walkthroughId) && !audioRefusal(clip.blob, clip.fileType)
      ? {
          localId,
          walkthroughId,
          nodeId: clip.nodeId,
          kind: "audio" as const,
          file: new File([clip.blob], clip.fileName, { type: normalizeAudioMime(clip.fileType) }),
          durationMs: clip.durationMs,
          capturedAtMs,
        }
      : null;
  const settle = waiting ? uploadsInFlight.track(localId, waiting) : () => {};
  const result = isUnsavedNodeId(clip.nodeId)
    ? (audioRefusal(clip.blob, clip.fileType) ?? OFFLINE)
    : await uploadPinAudio(clip).catch(() => OFFLINE);
  settle(!result.ok && result.transient ? "kept" : "done");
  if (result.ok) {
    const shown = dispatch
      ? await showUploadedAudio({ dispatch, nodeId: clip.nodeId, upload: result, capturedAtMs })
      : null;
    return {
      state: "uploaded",
      audioId: result.audioId,
      ...(shown && !shown.ok ? { notShown: shown.reason } : {}),
    };
  }
  if (result.transient && dispatch && waiting) {
    const { file } = waiting;
    const kept = await keepPendingMedia(waiting);
    if (kept) {
      dispatch({
        type: "MEDIA_UPLOAD_STARTED",
        pinId: clip.nodeId,
        upload: { localId, fileName: clip.fileName, kind: "audio", status: "waiting", file },
      });
      return { state: "kept" };
    }
  }
  return { state: "failed", reason: result.reason };
}

/** Sends one kept clip. "offline" leaves it on the device. */
export async function sendWaitingAudio(
  media: PendingMedia,
  nodeId: string,
  dispatch: Dispatch<PinLayerAction>,
): Promise<"uploaded" | "offline" | "refused"> {
  const { localId, file } = media;
  dispatch({ type: "MEDIA_UPLOAD_RETRY", pinId: nodeId, localId });
  const result = await uploadPinAudio({
    nodeId,
    blob: file,
    fileName: file.name,
    fileType: file.type,
    durationMs: media.durationMs,
  }).catch(() => OFFLINE);
  if (!result.ok && result.transient) {
    dispatch({ type: "MEDIA_UPLOAD_WAITING", pinId: nodeId, localId });
    return "offline";
  }
  await dropPendingMedia(localId);
  if (!result.ok) {
    dispatch({ type: "MEDIA_UPLOAD_FAILED", pinId: nodeId, localId, error: result.reason });
    return "refused";
  }
  await showUploadedAudio({
    dispatch,
    nodeId,
    upload: result,
    capturedAtMs: media.capturedAtMs ?? media.savedAt,
  });
  dispatch({ type: "MEDIA_UPLOAD_DISMISSED", pinId: nodeId, localId });
  return "uploaded";
}
