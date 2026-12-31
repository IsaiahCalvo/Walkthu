import type { Dispatch } from "react";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { dropPendingMedia, keepPendingMedia, noteLeftAsset, uploadsInFlight, type PendingMedia } from "@/lib/pending-media";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { audioRefusal, normalizeAudioMime, uploadPinAudio, type UploadPinAudioArgs } from "@/lib/pin-audio";
import type { AudioRecorderHandle } from "./audio-recorder";
import type { PinLayerAction } from "./pin-state";
import { showUploadedAudio } from "./show-uploaded-audio";
import { isUnsavedNodeId } from "./smart-delete-behavior";

export type AudioClip = UploadPinAudioArgs & {
  capturedAtMs: number;
  /** What this device keeps the recording under already (keep-while-recording.ts). */
  localId?: string;
};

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
  clip: { capturedAtMs, localId: recordedAs, ...clip },
  localId = recordedAs ?? `audio-${clip.nodeId}-${capturedAtMs}-${Math.random().toString(36).slice(2, 8)}`,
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
  if (!waiting) uploadsInFlight.forget(localId);
  const settle = waiting ? uploadsInFlight.track(localId, waiting) : () => {};
  const result = isUnsavedNodeId(clip.nodeId)
    ? (audioRefusal(clip.blob, clip.fileType) ?? OFFLINE)
    : await uploadPinAudio({ ...clip, ...(waiting ? { onAsset: (id: string) => void noteLeftAsset(localId, id) } : {}) }).catch(() => OFFLINE);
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

type Recording = Parameters<typeof uploadOrKeepAudio>[0];

/**
 * Stops a recording whose pop-up or window is being closed, and puts it on the
 * Node: Escape or a press outside must not throw away what was said (KAL-1017).
 * Under a second is a slip of the hand, and goes.
 */
export async function keepClosedRecording(recorder: AudioRecorderHandle, to: Omit<Recording, "clip"> & { nodeId: string }) {
  if (recorder.getElapsedMs() < 1000) return recorder.cancel();
  const { nodeId, ...rest } = to;
  const { blob, mimeType, fileExtension, durationMs, localId } = await recorder.stop();
  const capturedAtMs = Date.now();
  await saveClosedRecording({
    ...rest,
    clip: { nodeId, blob, fileName: `recording-${capturedAtMs}.${fileExtension}`, fileType: mimeType, durationMs, capturedAtMs, localId },
  });
}

async function saveClosedRecording(recording: Recording) {
  const outcome = await uploadOrKeepAudio(recording);
  if (outcome.state === "failed") offerRecordingAgain(recording, outcome.reason);
  else showToast("Recording saved on the Node", "success");
}

/** A recording that didn't save, once the place that showed it is closed. */
export function offerRecordingAgain(recording: Recording, reason: string) {
  showToast(`Recording not saved. ${reason}`, "error", {
    action: { label: "Try again", onClick: () => void saveClosedRecording(recording) },
  });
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
    // It keeps the id a job file made here meanwhile gave it (walk-on-device.ts).
    fromMediaId: localId,
    onAsset: (id) => void noteLeftAsset(localId, id),
    ...(media.leftAssetId ? { resumeAssetId: media.leftAssetId } : {}),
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
