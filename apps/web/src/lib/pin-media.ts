"use client";

import {
  createSignedUploadUrlForPinMediaAction,
  attachMediaAction,
} from "@/app/actions";

const MAX_BYTES = 100 * 1024 * 1024; // 100 MB cap, matches Phase 2.
const SUPPORTED_IMAGE_EXT = ["png", "jpg", "jpeg", "heic", "webp", "gif"];
const SUPPORTED_VIDEO_EXT = ["mp4", "mov", "webm", "m4v"];

export type UploadProgress = {
  percent: number;
  bytesUploaded: number;
  bytesTotal: number;
};

export type UploadPinMediaResult =
  | { ok: true; mediaAssetId: string }
  | {
      ok: false;
      reason: string;
      code: "unsupported_format" | "too_large" | "empty" | "server" | "transport";
    };

export async function uploadPinMedia(args: {
  nodeId: string;
  file: File;
  onProgress?: (p: UploadProgress) => void;
}): Promise<UploadPinMediaResult> {
  const { nodeId, file, onProgress } = args;

  // 1. Pre-validate extension + MIME
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const isImage =
    SUPPORTED_IMAGE_EXT.includes(ext) || file.type.startsWith("image/");
  const isVideo =
    SUPPORTED_VIDEO_EXT.includes(ext) || file.type.startsWith("video/");
  const kind: "photo" | "video" | null = isImage
    ? "photo"
    : isVideo
      ? "video"
      : null;
  if (!kind) {
    return {
      ok: false,
      reason: "That file type isn't supported — try a photo or video.",
      code: "unsupported_format",
    };
  }
  if (file.size <= 0) {
    return { ok: false, reason: "Empty file.", code: "empty" };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, reason: "File too large — 100 MB max.", code: "too_large" };
  }

  // 2. Server Action prep — pre-insert media_assets row + returns signed PUT URL
  const prep = await createSignedUploadUrlForPinMediaAction({
    nodeId,
    kind,
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type,
  });
  if (!prep.ok) {
    return { ok: false, reason: prep.reason, code: "server" };
  }

  // 3. Browser XHR PUT to Storage with progress callback (mirrors upload-flow.ts pattern)
  try {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", prep.uploadUrl, true);
      xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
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
      xhr.send(file);
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Upload failed";
    return { ok: false, reason, code: "transport" };
  }

  // 4. Server Action register — marks the media_assets row as visible to the viewer
  const finalize = await attachMediaAction({
    nodeId,
    mediaAssetId: prep.mediaAssetId,
  });
  if (!finalize.ok) {
    return { ok: false, reason: finalize.reason, code: "server" };
  }

  return { ok: true, mediaAssetId: prep.mediaAssetId };
}
