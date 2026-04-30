"use client";

import {
  createSignedUploadUrlForPinMediaAction,
  attachMediaAction,
  deleteMediaAction,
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

type PutResult =
  | { ok: true }
  | { ok: false; reason: string; transient: boolean };

// 03.5-09l: PUT to a signed URL. `transient=true` means a retry-with-fresh-URL
// might succeed (HTTP 5xx, 408, 429, network error, timeout). `transient=false`
// means the failure won't recover on retry (HTTP 4xx — signed URL expired,
// permission denied, etc).
async function putToSignedUrl(
  uploadUrl: string,
  file: File,
  onProgress?: (p: UploadProgress) => void,
): Promise<PutResult> {
  return new Promise<PutResult>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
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
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ ok: true });
        return;
      }
      const reason = `Upload failed: ${xhr.status} ${xhr.statusText || ""}`.trim();
      const transient =
        xhr.status >= 500 || xhr.status === 408 || xhr.status === 429;
      resolve({ ok: false, reason, transient });
    };
    xhr.onerror = () =>
      resolve({
        ok: false,
        reason: "Upload failed — check your connection.",
        transient: true,
      });
    xhr.ontimeout = () =>
      resolve({
        ok: false,
        reason: "Upload session expired — try again.",
        transient: true,
      });
    xhr.send(file);
  });
}

type PrepAndUploadResult =
  | { ok: true; mediaAssetId: string }
  | {
      ok: false;
      reason: string;
      transient: boolean;
      code: "server" | "transport";
    };

// 03.5-09l: full prep + PUT cycle for one attempt. Pre-inserts the media_assets
// row, requests a signed upload URL, PUTs the file. On any failure (server prep
// or transport), the orphan row is soft-deleted before returning so the bucket
// doesn't accumulate zombies and the row never surfaces in a future fetch.
async function prepAndUpload(args: {
  nodeId: string;
  kind: "photo" | "video";
  file: File;
  onProgress?: (p: UploadProgress) => void;
}): Promise<PrepAndUploadResult> {
  const prep = await createSignedUploadUrlForPinMediaAction({
    nodeId: args.nodeId,
    kind: args.kind,
    fileName: args.file.name,
    fileSize: args.file.size,
    fileType: args.file.type,
  });
  if (!prep.ok) {
    return {
      ok: false,
      reason: prep.reason,
      transient: false,
      code: "server",
    };
  }

  const put = await putToSignedUrl(prep.uploadUrl, args.file, args.onProgress);
  if (!put.ok) {
    if (typeof window !== "undefined") {
      console.log("[upload:cleanup]", {
        mediaAssetId: prep.mediaAssetId,
        reason: put.reason,
        transient: put.transient,
      });
    }
    // Best-effort soft-delete of the orphaned row. If the cleanup itself fails
    // (rare), proceed — we've already failed once and a sweeper can mop up.
    await deleteMediaAction({ mediaAssetId: prep.mediaAssetId }).catch(() => {});
    return {
      ok: false,
      reason: put.reason,
      transient: put.transient,
      code: "transport",
    };
  }

  return { ok: true, mediaAssetId: prep.mediaAssetId };
}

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

  // 2 + 3 (bundled): prep + PUT with a one-shot retry on transient failures.
  // The pre-inserted media_assets row + signed URL are single-use, so the
  // retry requests a fresh pair (the previous one is soft-deleted inside
  // prepAndUpload before this returns). Cap retries at 1 to avoid looping
  // on a real outage.
  let attempt = await prepAndUpload({ nodeId, kind, file, onProgress });
  if (!attempt.ok && attempt.transient) {
    if (typeof window !== "undefined") {
      console.warn("[upload:retry]", {
        nodeId,
        fileName: file.name,
        reason: attempt.reason,
      });
    }
    attempt = await prepAndUpload({ nodeId, kind, file, onProgress });
  }
  if (!attempt.ok) {
    return { ok: false, reason: attempt.reason, code: attempt.code };
  }

  // 4. Server Action register — marks the media_assets row as visible.
  const finalize = await attachMediaAction({
    nodeId,
    mediaAssetId: attempt.mediaAssetId,
  });
  if (!finalize.ok) {
    return { ok: false, reason: finalize.reason, code: "server" };
  }

  return { ok: true, mediaAssetId: attempt.mediaAssetId };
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
