"use client";

import {
  createSignedUploadUrlForPinMediaAction,
  attachAudioAction,
} from "@/app/actions/media-actions";
import type { UploadProgress } from "./pin-media";

// Re-export UploadProgress so callers only need to import from pin-audio.
export type { UploadProgress };

const MAX_BYTES = 100 * 1024 * 1024; // 100 MB cap, matches Phase 2.
const ALLOWED_AUDIO_MIME = new Set([
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/webm",
  "audio/x-m4a",
  "audio/aac",
]);

// MediaRecorder emits codec-tagged MIMEs like "audio/webm;codecs=opus" — the
// allow-list is keyed on the bare type. Strip the `;codecs=...` suffix (and any
// other parameters) before validation, and pass the normalized form to the
// server + Storage Content-Type so the round-trip stays consistent.
export function normalizeAudioMime(mime: string): string {
  return (mime ?? "").split(";")[0].trim().toLowerCase();
}

export type UploadPinAudioResult =
  | {
      ok: true;
      audioId: string; // audioId === mediaAssetId (audio stored as media_assets per Plan 01)
      createdDuringRecordingId: string | null;
      createdDuringRecordingStartedAt: string | null;
    }
  | {
      ok: false;
      reason: string;
      code: "unsupported_format" | "too_large" | "empty" | "server" | "transport";
    };

/**
 * Upload a per-pin audio recording using the Phase 2 4-step signed-URL pattern.
 *
 * Accepts a `Blob` (from `MediaRecorder` for live recordings) or a `File`
 * (from the mp3 upload path). The caller must supply `fileName` and `fileType`
 * in both cases — MediaRecorder Blobs have no `.name` property.
 *
 * Storage path (D-49): walkthroughs/{walkthroughId}/nodes/{nodeId}/audio/{mediaAssetId}.{ext}
 */
export async function uploadPinAudio(args: {
  nodeId: string;
  blob: Blob;
  fileName: string; // e.g. "recording-1714302000000.webm" for live record; original name for upload
  fileType: string; // MIME, e.g. "audio/webm" or "audio/mpeg"
  onProgress?: (p: UploadProgress) => void;
}): Promise<UploadPinAudioResult> {
  const { nodeId, blob, fileName, onProgress } = args;
  const normalizedType = normalizeAudioMime(args.fileType);

  // 1. Pre-validate MIME + size
  if (!ALLOWED_AUDIO_MIME.has(normalizedType)) {
    return {
      ok: false,
      reason: "Audio must be mp3, mp4/m4a, wav, or webm.",
      code: "unsupported_format",
    };
  }
  if (blob.size <= 0) {
    return { ok: false, reason: "Empty audio blob.", code: "empty" };
  }
  if (blob.size > MAX_BYTES) {
    return { ok: false, reason: "File too large — 100 MB max.", code: "too_large" };
  }

  // 2. Server Action prep — pre-insert media_assets row (kind='audio') + returns signed PUT URL
  const prep = await createSignedUploadUrlForPinMediaAction({
    nodeId,
    kind: "audio",
    fileName,
    fileSize: blob.size,
    fileType: normalizedType,
  });
  if (!prep.ok) {
    return { ok: false, reason: prep.reason, code: "server" };
  }

  // 3. Browser XHR PUT to Storage with progress callback (mirrors upload-flow.ts pattern).
  //    `xhr.send(blob)` works for both Blob (MediaRecorder) and File (upload path).
  try {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", prep.uploadUrl, true);
      xhr.setRequestHeader("Content-Type", normalizedType || "application/octet-stream");
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress({
            percent: Math.round((e.loaded / e.total) * 100),
            bytesUploaded: e.loaded,
            bytesTotal: e.total,
          });
        }
      };
      xhr.onload = () =>
        xhr.status >= 200 && xhr.status < 300
          ? resolve()
          : reject(
              new Error(
                `Upload failed: ${xhr.status} ${xhr.statusText || ""}`.trim(),
              ),
            );
      xhr.onerror = () =>
        reject(new Error("Upload failed — check your connection."));
      xhr.ontimeout = () =>
        reject(new Error("Upload session expired — try again."));
      xhr.send(blob);
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Upload failed";
    return { ok: false, reason, code: "transport" };
  }

  // 4. Server Action register — asserts kind='audio' then marks the row visible.
  const finalize = await attachAudioAction({
    nodeId,
    mediaAssetId: prep.mediaAssetId,
  });
  if (!finalize.ok) {
    return { ok: false, reason: finalize.reason, code: "server" };
  }

  return {
    ok: true,
    audioId: prep.mediaAssetId,
    createdDuringRecordingId: prep.createdDuringRecordingId,
    createdDuringRecordingStartedAt: prep.createdDuringRecordingStartedAt,
  };
}
