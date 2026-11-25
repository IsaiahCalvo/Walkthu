import type { Dispatch } from "react";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import type { UploadPinAudioResult } from "@/lib/pin-audio";
import type { PinLayerAction } from "./pin-state";

type UploadedAudio = Extract<UploadPinAudioResult, { ok: true }>;

/**
 * Puts a just-saved audio clip on its Node now, as photos are (MEDIA_UPLOAD_
 * CONFIRMED), so it shows without a reload (Walkthu #361).
 */
export async function showUploadedAudio({
  dispatch,
  nodeId,
  upload,
  capturedAtMs,
}: {
  dispatch: Dispatch<PinLayerAction>;
  nodeId: string;
  upload: UploadedAudio;
  capturedAtMs: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const urlRes = await getSignedReadUrlForMediaAssetAction({
    mediaAssetId: upload.audioId,
  }).catch(() => ({ ok: false as const, reason: "The clip is saved. Reload to play it." }));
  if (!urlRes.ok) return { ok: false, reason: urlRes.reason };
  dispatch({
    type: "MEDIA_UPLOAD_CONFIRMED",
    pinId: nodeId,
    localId: `audio-${upload.audioId}`,
    record: {
      id: upload.audioId,
      kind: "audio",
      node_id: nodeId,
      captured_at_ms: capturedAtMs,
      storage_path: "",
      created_during_recording_id: upload.createdDuringRecordingId,
      createdDuringRecordingStartedAt: upload.createdDuringRecordingStartedAt,
      signedUrl: urlRes.signedReadUrl,
    },
  });
  return { ok: true };
}
