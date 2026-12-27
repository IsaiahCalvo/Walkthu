"use client";

import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import {
  createSignedUploadUrlForPinMediaAction,
  createSignedUploadUrlForWalkthroughMediaAction,
  attachMediaAction,
  deleteMediaAction,
  finalizeWalkthroughMediaAction,
  getSignedReadUrlForMediaAssetAction,
} from "@/app/actions/media-actions";
import { drawablePhoto } from "@/lib/heic-photo";
import { photoWithoutLocation } from "@/lib/photo-location";
import { photoWithinLimit } from "@/lib/photo-size";

const SUPPORTED_IMAGE_EXT = ["png", "jpg", "jpeg", "heic", "webp", "gif"];
const SUPPORTED_VIDEO_EXT = ["mp4", "mov", "webm", "m4v"];

export type UploadProgress = {
  percent: number;
  bytesUploaded: number;
  bytesTotal: number;
};

export type UploadPinMediaResult =
  | {
      ok: true;
      mediaAssetId: string;
      createdDuringRecordingId: string | null;
      createdDuringRecordingStartedAt: string | null;
    }
  | {
      ok: false;
      reason: string;
      code: "unsupported_format" | "too_large" | "empty" | "server" | "transport";
      /** The connection or the server gave out: the same file can go up later. */
      transient?: boolean;
      /**
       * The server may still have this file: its answer never came. Pass it
       * back as `resumeAssetId` next time, so the file isn't added twice.
       */
      leftAssetId?: string;
    };

export type UploadWalkthroughMediaResult = UploadPinMediaResult;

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
  | {
      ok: true;
      mediaAssetId: string;
      createdDuringRecordingId: string | null;
      createdDuringRecordingStartedAt: string | null;
    }
  | {
      ok: false;
      reason: string;
      transient: boolean;
      code: "server" | "transport";
      leftAssetId?: string;
    };

const NO_ANSWER = "Upload failed — check your connection.";

/**
 * Asks the server to check a sent file and show it. "no answer" when the
 * request never came back, or the sign-in ended: the file may be up there.
 */
async function askToFinish(
  ask: () => Promise<{ ok: true } | { ok: false; reason: string }>,
): Promise<{ state: "done" } | { state: "refused"; reason: string } | { state: "no answer" }> {
  try {
    const result = await ask();
    return result.ok ? { state: "done" } : { state: "refused", reason: result.reason };
  } catch {
    return { state: "no answer" };
  }
}

/** Takes back the row of a file that didn't make it up. False: no answer. */
async function takeBack(mediaAssetId: string): Promise<boolean> {
  try {
    await deleteMediaAction({ mediaAssetId });
    return true;
  } catch {
    return false;
  }
}

function finishedEarlier(mediaAssetId: string): UploadPinMediaResult {
  return {
    ok: true,
    mediaAssetId,
    createdDuringRecordingId: null,
    createdDuringRecordingStartedAt: null,
  };
}

function leftBehind(mediaAssetId: string): UploadPinMediaResult {
  return { ok: false, reason: NO_ANSWER, code: "transport", transient: true, leftAssetId: mediaAssetId };
}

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
    // Soft-delete the orphaned row. When that gets no answer either, the row
    // is handed back, so the next try finishes or clears it first.
    const cleared = await takeBack(prep.mediaAssetId);
    return {
      ok: false,
      reason: put.reason,
      transient: put.transient,
      code: "transport",
      ...(cleared ? {} : { leftAssetId: prep.mediaAssetId }),
    };
  }
  // A Node's file is checked and made visible by attachMediaAction in
  // uploadPinMedia. finalizeWalkthroughMediaAction is for walkthrough-wide
  // media only: it refuses a file that belongs to a Node.

  return {
    ok: true,
    mediaAssetId: prep.mediaAssetId,
    createdDuringRecordingId: prep.createdDuringRecordingId,
    createdDuringRecordingStartedAt: prep.createdDuringRecordingStartedAt,
  };
}

async function prepAndUploadWalkthrough(args: {
  walkthroughId: string;
  kind: "photo" | "video";
  file: File;
  onProgress?: (p: UploadProgress) => void;
}): Promise<PrepAndUploadResult> {
  const prep = await createSignedUploadUrlForWalkthroughMediaAction({
    walkthroughId: args.walkthroughId,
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
    const cleared = await takeBack(prep.mediaAssetId);
    return {
      ok: false,
      reason: put.reason,
      transient: put.transient,
      code: "transport",
      ...(cleared ? {} : { leftAssetId: prep.mediaAssetId }),
    };
  }

  const finish = await askToFinish(() =>
    finalizeWalkthroughMediaAction({ mediaAssetId: prep.mediaAssetId }),
  );
  if (finish.state !== "done") {
    return finish.state === "refused"
      ? { ok: false, reason: finish.reason, transient: false, code: "server" }
      : {
          ok: false,
          reason: NO_ANSWER,
          transient: true,
          code: "transport",
          leftAssetId: prep.mediaAssetId,
        };
  }

  return {
    ok: true,
    mediaAssetId: prep.mediaAssetId,
    createdDuringRecordingId: prep.createdDuringRecordingId,
    createdDuringRecordingStartedAt: prep.createdDuringRecordingStartedAt,
  };
}

export async function uploadPinMedia(args: {
  nodeId: string;
  file: File;
  onProgress?: (p: UploadProgress) => void;
  /** `leftAssetId` of the last try. */
  resumeAssetId?: string;
}): Promise<UploadPinMediaResult> {
  const { nodeId, file, onProgress, resumeAssetId } = args;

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
    return { ok: false, reason: "This file is empty.", code: "empty" };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: "File too large — 50 MB max.", code: "too_large" };
  }

  // The last try may have landed without an answer: finish that one first. A
  // refusal means it never got there (the server clears it), so send again.
  if (resumeAssetId) {
    const finish = await askToFinish(() => attachMediaAction({ nodeId, mediaAssetId: resumeAssetId }));
    if (finish.state === "done") return finishedEarlier(resumeAssetId);
    if (finish.state === "no answer") return leftBehind(resumeAssetId);
  }

  // 2 + 3 (bundled): prep + PUT with a one-shot retry on transient failures.
  // The pre-inserted media_assets row + signed URL are single-use, so the
  // retry requests a fresh pair (the previous one is soft-deleted inside
  // prepAndUpload before this returns). Cap retries at 1 to avoid looping
  // on a real outage.
  const upload = kind === "photo" ? await photoWithoutLocation(await photoWithinLimit(await drawablePhoto(file))) : file;
  let attempt = await prepAndUpload({ nodeId, kind, file: upload, onProgress });
  if (!attempt.ok && attempt.transient && !attempt.leftAssetId) {
    attempt = await prepAndUpload({ nodeId, kind, file: upload, onProgress });
  }
  if (!attempt.ok) {
    const { reason, code, transient, leftAssetId } = attempt;
    return { ok: false, reason, code, ...(transient ? { transient } : {}), ...(leftAssetId ? { leftAssetId } : {}) };
  }

  // 4. Server Action register — marks the media_assets row as visible.
  const sentAssetId = attempt.mediaAssetId;
  const finish = await askToFinish(() => attachMediaAction({ nodeId, mediaAssetId: sentAssetId }));
  if (finish.state === "no answer") return leftBehind(sentAssetId);
  if (finish.state === "refused") {
    await takeBack(sentAssetId);
    return { ok: false, reason: finish.reason, code: "server" };
  }

  return {
    ok: true,
    mediaAssetId: attempt.mediaAssetId,
    createdDuringRecordingId: attempt.createdDuringRecordingId,
    createdDuringRecordingStartedAt: attempt.createdDuringRecordingStartedAt,
  };
}

export async function uploadWalkthroughMedia(args: {
  walkthroughId: string;
  file: File;
  onProgress?: (p: UploadProgress) => void;
  /** `leftAssetId` of the last try. */
  resumeAssetId?: string;
}): Promise<UploadWalkthroughMediaResult> {
  const { walkthroughId, file, onProgress, resumeAssetId } = args;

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
  if (file.size <= 0) return { ok: false, reason: "This file is empty.", code: "empty" };
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: "File too large — 50 MB max.", code: "too_large" };
  }

  if (resumeAssetId) {
    const finish = await askToFinish(() => finalizeWalkthroughMediaAction({ mediaAssetId: resumeAssetId }));
    if (finish.state === "done") return finishedEarlier(resumeAssetId);
    if (finish.state === "no answer") return leftBehind(resumeAssetId);
  }

  const upload = kind === "photo" ? await photoWithoutLocation(await photoWithinLimit(await drawablePhoto(file))) : file;
  let attempt = await prepAndUploadWalkthrough({ walkthroughId, kind, file: upload, onProgress });
  if (!attempt.ok && attempt.transient && !attempt.leftAssetId) {
    attempt = await prepAndUploadWalkthrough({ walkthroughId, kind, file: upload, onProgress });
  }
  if (!attempt.ok) {
    const { reason, code, transient, leftAssetId } = attempt;
    return { ok: false, reason, code, ...(transient ? { transient } : {}), ...(leftAssetId ? { leftAssetId } : {}) };
  }

  return {
    ok: true,
    mediaAssetId: attempt.mediaAssetId,
    createdDuringRecordingId: attempt.createdDuringRecordingId,
    createdDuringRecordingStartedAt: attempt.createdDuringRecordingStartedAt,
  };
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

  const result = await uploadPinMedia({ nodeId, file, onProgress });
  if (!result.ok) {
    return { ok: false, reason: result.reason, code: result.code };
  }

  // Post-finalize: derive the signed read URL for the just-uploaded asset so
  // the editor can swap from the blob: URL to a real URL the <img> can read.
  const urlRes = await getSignedReadUrlForMediaAssetAction({
    mediaAssetId: result.mediaAssetId,
  });
  if (!urlRes.ok) {
    return { ok: false, reason: urlRes.reason, code: "no_signed_url" };
  }

  return {
    ok: true,
    mediaAssetId: result.mediaAssetId,
    signedReadUrl: urlRes.signedReadUrl,
  };
}
