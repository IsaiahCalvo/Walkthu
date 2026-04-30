"use client";

import {
  createSignedUploadUrlForPinMediaAction,
  attachMediaAction,
  getSignedReadUrlForMediaAssetAction,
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

  if (typeof window !== "undefined") {
    console.log("[upload:lib-start]", {
      nodeId,
      fileName: file.name,
      fileSize: file.size,
      fileType: file.type,
    });
  }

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

// ============================================================================
// Phase 03.5-04 (D-14) — Editor-flavor upload helper.
//
// The TipTap image NodeView (`tiptap-image-node.tsx`) inserts a block-level
// image with an optimistic `blob:` URL and then must swap to a signed-read URL
// once the upload completes. The base `uploadPinMedia` only returns
// `mediaAssetId` — the editor needs the URL too. Rather than mutate the
// existing helper signature (which `popup.tsx` / `pin-sidebar.tsx` carousels
// already call), we expose a NEW helper that wraps the same flow and tacks
// on a post-finalize `getSignedReadUrlForMediaAssetAction` round-trip.
//
// Diagnostic seams (`[image-resize:upload-*]`) per D-19 / Plan 04 spec; Plan 10
// strips them at phase close.
// ============================================================================

export type UploadPinMediaForEditorResult =
  | { ok: true; mediaAssetId: string; signedReadUrl: string }
  | {
      ok: false;
      reason: string;
      code:
        | "unsupported_format"
        | "too_large"
        | "empty"
        | "server"
        | "transport"
        | "no_signed_url";
    };

export async function uploadPinMediaForEditor(args: {
  nodeId: string;
  file: File;
  onProgress?: (p: UploadProgress) => void;
}): Promise<UploadPinMediaForEditorResult> {
  const { nodeId, file, onProgress } = args;

  if (typeof window !== "undefined") {
    console.log("[image-resize:upload-start]", {
      name: file.name,
      size: file.size,
      type: file.type,
      nodeId,
    });
  }

  const result = await uploadPinMedia({ nodeId, file, onProgress });
  if (!result.ok) {
    if (typeof window !== "undefined") {
      console.warn("[image-resize:upload-failed]", { reason: result.reason, code: result.code });
    }
    return { ok: false, reason: result.reason, code: result.code };
  }

  // Post-finalize: derive the signed read URL for the just-uploaded asset so
  // the editor can swap from the blob: URL to a real URL the <img> can read.
  const urlRes = await getSignedReadUrlForMediaAssetAction({
    mediaAssetId: result.mediaAssetId,
  });
  if (!urlRes.ok) {
    if (typeof window !== "undefined") {
      console.warn("[image-resize:upload-failed]", {
        reason: urlRes.reason,
        code: "no_signed_url",
        mediaAssetId: result.mediaAssetId,
      });
    }
    return { ok: false, reason: urlRes.reason, code: "no_signed_url" };
  }

  if (typeof window !== "undefined") {
    console.log("[image-resize:upload-success]", {
      name: file.name,
      size: file.size,
      mediaAssetId: result.mediaAssetId,
      signedReadUrlPrefix: urlRes.signedReadUrl.slice(0, 80),
    });
  }

  return {
    ok: true,
    mediaAssetId: result.mediaAssetId,
    signedReadUrl: urlRes.signedReadUrl,
  };
}
