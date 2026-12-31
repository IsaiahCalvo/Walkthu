"use client";

import { uploadFailureReason } from "@/lib/unplanned-failure-words";
import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import {
  createSignedUploadUrlForPinMediaAction,
  attachAudioAction,
} from "@/app/actions/media-actions";
import { clearMediaLeftovers, discardUpload } from "./media-leftovers";
import type { UploadProgress } from "./pin-media";
import { dispatchWalkthroughEvent } from "./walkthrough-events";

// Re-export UploadProgress so callers only need to import from pin-audio.
export type { UploadProgress };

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

const AUDIO_TYPE_BY_EXTENSION: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  webm: "audio/webm",
};

/**
 * What the file picker offers. The extensions matter: some systems (Linux
 * Chrome among them) give an .m4a no type, or one the type list misses, so
 * a type-only list can hide the file or refuse it (Walkthu #361).
 */
export const ACCEPT_AUDIO = [
  ...Object.keys(AUDIO_TYPE_BY_EXTENSION).map((ext) => `.${ext}`),
  ...ALLOWED_AUDIO_MIME,
].join(",");

/** A picked file's audio type, from its name when the browser gave none we know. */
export function audioTypeFor(file: { name: string; type: string }): string {
  const given = normalizeAudioMime(file.type);
  if (ALLOWED_AUDIO_MIME.has(given)) return given;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return AUDIO_TYPE_BY_EXTENSION[ext] ?? given;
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
      /** The connection or the server gave out: the same clip can go up later. */
      transient?: boolean;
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
export async function uploadPinAudio(args: UploadPinAudioArgs): Promise<UploadPinAudioResult> {
  try {
    return await sendPinAudio(args);
  } catch {
    // With no connection a server action rejects. Left inside a transition,
    // that closes the whole walkthrough (KAL-687), clip and all.
    return { ok: false, reason: "Upload failed. Check your connection.", code: "transport", transient: true };
  }
}

export type UploadPinAudioArgs = {
  nodeId: string;
  blob: Blob;
  fileName: string; // e.g. "recording-1714302000000.webm" for live record; original name for upload
  fileType: string; // MIME, e.g. "audio/webm" or "audio/mpeg"
  /** Length of the clip. A live recording knows it; a picked file is measured here. */
  durationMs?: number;
  onProgress?: (p: UploadProgress) => void;
  /** Hears the server's id for the clip as it starts: the next `resumeAssetId` if the page closes. */
  onAsset?: (mediaAssetId: string) => void;
  resumeAssetId?: string;
  /** Its id in the job file it came with. */
  fromMediaId?: string;
};

/** Why this clip can never go up, or null. */
export function audioRefusal(blob: Blob, fileType: string): Extract<UploadPinAudioResult, { ok: false }> | null {
  const normalizedType = normalizeAudioMime(fileType);
  if (!ALLOWED_AUDIO_MIME.has(normalizedType)) {
    return {
      ok: false,
      reason: "Audio must be an MP3, M4A, MP4, WAV or WebM file.",
      code: "unsupported_format",
    };
  }
  if (blob.size <= 0) {
    return { ok: false, reason: "This audio is empty. Try again.", code: "empty" };
  }
  if (blob.size > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: "File too large. The most is 50 MB.", code: "too_large" };
  }
  return null;
}

class PutRefused extends Error {}

async function sendPinAudio(args: UploadPinAudioArgs): Promise<UploadPinAudioResult> {
  const { nodeId, blob, fileName, onProgress } = args;
  const normalizedType = normalizeAudioMime(args.fileType);

  // 1. Pre-validate MIME + size
  const refusal = audioRefusal(blob, args.fileType);
  if (refusal) return refusal;

  // The page closed on the last try, and the clip may have landed: finish that
  // one. A refusal means it never got there, so send again.
  if (args.resumeAssetId) {
    const finish = await attachAudioAction({ nodeId, mediaAssetId: args.resumeAssetId });
    if (finish.ok) {
      return { ok: true, audioId: args.resumeAssetId, createdDuringRecordingId: null, createdDuringRecordingStartedAt: null };
    }
  }

  // The clip's length goes on its row so the walk's Audio total counts it (tester report Walkthu #347).
  const durationMs = validDurationMs(args.durationMs) ?? (await readAudioDurationMs(blob));

  await clearMediaLeftovers();
  // 2. Server Action prep — pre-insert media_assets row (kind='audio') + returns signed PUT URL
  const prep = await createSignedUploadUrlForPinMediaAction({
    nodeId,
    kind: "audio",
    fileName,
    fileSize: blob.size,
    fileType: normalizedType,
    ...(durationMs !== null ? { durationMs } : {}),
    ...(args.fromMediaId ? { fromMediaId: args.fromMediaId } : {}),
  });
  if (!prep.ok) {
    return { ok: false, reason: prep.reason, code: "server" };
  }

  args.onAsset?.(prep.mediaAssetId);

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
              Object.assign(
                new (xhr.status >= 500 || xhr.status === 408 || xhr.status === 429 ? Error : PutRefused)(
                  `Upload failed: ${xhr.status} ${xhr.statusText || ""}`.trim(),
                ),
                { status: xhr.status },
              ),
            );
      xhr.onerror = () =>
        reject(new Error("Upload failed. Check your connection."));
      xhr.ontimeout = () =>
        reject(new Error("Upload session expired. Try again."));
      xhr.send(blob);
    });
  } catch (err) {
    const reason = uploadFailureReason("Couldn\u2019t upload the recording", err);
    await discardUpload(prep.mediaAssetId);
    return { ok: false, reason, code: "transport", ...(err instanceof PutRefused ? {} : { transient: true }) };
  }

  // 4. Server Action register — asserts kind='audio' then marks the row visible.
  const finalize = await attachAudioAction({
    nodeId,
    mediaAssetId: prep.mediaAssetId,
  }).catch(() => null);
  if (!finalize) {
    await discardUpload(prep.mediaAssetId);
    return { ok: false, reason: "Upload failed. Check your connection.", code: "transport", transient: true };
  }
  if (!finalize.ok) {
    await discardUpload(prep.mediaAssetId);
    return { ok: false, reason: finalize.reason, code: "server" };
  }

  if (prep.walkthroughId && durationMs !== null) {
    dispatchWalkthroughEvent("walkthrough.media.confirmed", {
      walkthroughId: prep.walkthroughId,
      nodeId,
      mediaId: prep.mediaAssetId,
      kind: "audio",
      durationMs,
    });
  }

  return {
    ok: true,
    audioId: prep.mediaAssetId,
    createdDuringRecordingId: prep.createdDuringRecordingId,
    createdDuringRecordingStartedAt: prep.createdDuringRecordingStartedAt,
  };
}

/** A whole number of ms between 1 ms and 24 hours, else null. */
export function validDurationMs(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const ms = Math.round(value);
  return ms > 0 && ms <= 24 * 60 * 60 * 1000 ? ms : null;
}

/**
 * The length of an audio file as the browser reads it, or null when it can't
 * tell within a few seconds. A recorder's webm often says Infinity until the
 * whole file is read; seeking far past the end makes the browser work it out.
 */
export function readAudioDurationMs(blob: Blob, timeoutMs = 5000): Promise<number | null> {
  if (typeof document === "undefined" || typeof URL?.createObjectURL !== "function") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    let url: string | null = null;
    let settled = false;
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeAttribute("src");
      if (url) URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    const read = () => {
      if (Number.isFinite(audio.duration)) finish(validDurationMs(audio.duration * 1000));
    };
    audio.preload = "metadata";
    audio.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audio.duration)) read();
      else audio.currentTime = 1e9;
    });
    audio.addEventListener("durationchange", read);
    audio.addEventListener("error", () => finish(null));
    try {
      url = URL.createObjectURL(blob);
      audio.src = url;
    } catch {
      finish(null);
    }
  });
}
