"use client";

import { newWalkFailureReason } from "@/lib/desktop/desktop-app";
import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import {
  cancelExistingFloorAssetUploadAction,
  cancelFloorAssetUploadAction,
  createExistingFloorUploadUrlAction,
  createSignedUploadUrlAction,
  registerExistingFloorAssetAction,
  registerFloorAssetAction,
  type NewWalkthroughIds,
} from "@/app/actions/walkthrough-upload-actions";
import type { CameFrom } from "@/lib/suite/brought-media";
import type { PdfFirstPagePreview } from "./pdf-first-page-preview";
import { isServerFault } from "./server-reach";
import { unplannedFailureWords, uploadFailureReason } from "./unplanned-failure-words";
import { savePdfPageRastersInBackground } from "./pdf-page-rasters-background";
import { planToStore } from "./plan-to-store";
import { blamesTheFile, EMPTY_FILE, TOO_LARGE_FILE, UNSUPPORTED_FILE, unreadablePdfReason } from "./plan-file-words";

export type UploadProgress = {
  percent: number;
  bytesUploaded: number;
  bytesTotal: number;
};

export type UploadResultErrorCode =
  "unsupported_format" | "too_large" | "empty" | "network" | "server" | "gone";

export type UploadResult =
  | { ok: true; walkthroughId: string; floorId: string; assetId?: string }
  | { ok: false; reason: string; code?: UploadResultErrorCode };

const SUPPORTED_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "heic"] as const;

/**
 * Read the first 64 bytes of `file` and return true if the prefix decodes to
 * something resembling an SVG document. Belt-and-suspenders complement to the
 * extension-based reject in `uploadAndCreateWalkthrough` — defends against
 * `evil.svg` renamed to `evil.png` with a spoofed `Content-Type`.
 *
 * Server-side `registerFloorAssetAction` runs the same regex against the
 * uploaded storage object before inserting the floor_assets row.
 */
const SVG_PREFIX_RE =
  /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i;

export async function sniffSvgPrefix(file: File): Promise<boolean> {
  const head = file.slice(0, 64);
  const buf = await head.arrayBuffer();
  // UTF-8 lossy decode — non-text bytes become replacement chars, which can
  // never satisfy the regex (regex requires `<svg` ASCII bytes near the start).
  const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  return SVG_PREFIX_RE.test(text);
}

function putSignedUpload({
  uploadUrl,
  body,
  onProgress,
  signal,
}: {
  uploadUrl: string;
  body: Blob;
  onProgress?: (event: ProgressEvent) => void;
  signal: AbortSignal;
}) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    const settle = (callback: () => void) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      callback();
    };
    const abort = () => xhr.abort();
    xhr.open("PUT", uploadUrl, true);
    xhr.setRequestHeader(
      "Content-Type",
      body.type || "application/octet-stream",
    );
    if (onProgress) xhr.upload.onprogress = onProgress;
    xhr.onload = () =>
      settle(() =>
        xhr.status >= 200 && xhr.status < 300
          ? resolve()
          : reject(
              Object.assign(
                new Error(`Upload failed: ${xhr.status} ${xhr.statusText || ""}`.trim()),
                { status: xhr.status },
              ),
            ),
      );
    xhr.onerror = () =>
      settle(() => reject(new Error("Upload failed. Check your connection.")));
    xhr.ontimeout = () =>
      settle(() => reject(new Error("Upload session expired. Try again.")));
    xhr.onabort = () =>
      settle(() => reject(new DOMException("Upload aborted", "AbortError")));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    xhr.send(body);
  });
}

export async function putSignedUploads(
  uploads: Array<{
    uploadUrl: string;
    body: Blob;
    onProgress?: (event: ProgressEvent) => void;
  }>,
  signal?: AbortSignal,
) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop, { once: true });
  let firstFailure: unknown;
  const pending = uploads.map((upload) =>
    putSignedUpload({ ...upload, signal: controller.signal }).catch((error) => {
      if (firstFailure === undefined) {
        firstFailure = error;
        controller.abort();
      }
      throw error;
    }),
  );
  await Promise.allSettled(pending);
  signal?.removeEventListener("abort", stop);
  if (firstFailure !== undefined) throw firstFailure;
}

const SAVE_FAILED_REASON = "Couldn\u2019t save this plan. Try again.";

// A failure must always say something: an empty reason hid the error and its
// Retry on Home (Walkthu #929).
export function shownReason(reason: string | null | undefined): string {
  return reason?.trim() ? reason : SAVE_FAILED_REASON;
}

/** No plain answer came back: the server's own fault, or no way to reach it. */
function noAnswerReason(caught: unknown): string {
  if (isServerFault(caught)) return unplannedFailureWords("Couldn\u2019t save this plan", caught);
  return "Couldn\u2019t reach Walkthru to save this plan. Check your connection and try again.";
}

/** A picked plan, checked and ready to send. */
export type ReadyPlan = { file: File; preview: PdfFirstPagePreview | null };
type Refused = Extract<UploadResult, { ok: false }>;

export async function uploadAndCreateWalkthrough({
  file,
  ids,
  onProgress,
}: {
  file: File;
  ids?: NewWalkthroughIds;
  onProgress?: (p: UploadProgress) => void;
}): Promise<UploadResult> {
  const ready = await readyPlan(file);
  return "reason" in ready ? ready : sendNewWalkthrough(ready, { ids, onProgress });
}

/** Everything about a new walk that needs no server. */
export async function readyPlan(file: File): Promise<ReadyPlan | Refused> {
  // Pre-upload validation (D-08 — fast-fail before any network).
  const converted = await planToStore(file);
  if ("error" in converted) return { ok: false, reason: converted.error, code: "unsupported_format" };
  file = converted.file;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (ext === "svg") {
    return {
      ok: false,
      reason: UNSUPPORTED_FILE,
      code: "unsupported_format",
    };
  }
  if (
    !SUPPORTED_EXTENSIONS.includes(ext as (typeof SUPPORTED_EXTENSIONS)[number])
  ) {
    return {
      ok: false,
      reason: UNSUPPORTED_FILE,
      code: "unsupported_format",
    };
  }
  if (file.size <= 0) {
    return { ok: false, reason: EMPTY_FILE, code: "empty" };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      reason: TOO_LARGE_FILE,
      code: "too_large",
    };
  }

  // Belt-and-suspenders: catch SVG content even when the extension/MIME lies.
  // Server-side `registerFloorAssetAction` repeats this check on the uploaded bytes.
  if (await sniffSvgPrefix(file)) {
    return {
      ok: false,
      reason: UNSUPPORTED_FILE,
      code: "unsupported_format",
    };
  }

  let pdfPreview: PdfFirstPagePreview | null = null;
  if (ext === "pdf") {
    try {
      const { createPdfFirstPagePreview } = await import(
        "./pdf-first-page-preview"
      );
      pdfPreview = await createPdfFirstPagePreview(file);
    } catch (error) {
      const reason = await unreadablePdfReason(file, error);
      return { ok: false, reason, code: blamesTheFile(reason) ? "unsupported_format" : "server" };
    }
  }

  return { file, preview: pdfPreview };
}

/**
 * Makes the walk on the server and sends its plan. With `ids` (the desktop
 * app) a send that got no answer can be made again, and goes on with the
 * same walk, so nothing it started is taken back here.
 */
export async function sendNewWalkthrough(
  { file, preview: pdfPreview }: ReadyPlan,
  { ids, onProgress, signal }: {
    ids?: NewWalkthroughIds;
    onProgress?: (p: UploadProgress) => void;
    signal?: AbortSignal;
  } = {},
): Promise<UploadResult> {
  // Step 1: Server Action creates metadata rows + returns signed upload URL.
  // A thrown server action (lost connection, server error) must end as a
  // shown failure, not leave the upload card at 0% with no way out.
  let caught: unknown = null;
  const noAnswer = (error: unknown) => {
    caught = error;
    return null;
  };
  const prep = await createSignedUploadUrlAction({
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type,
    preview: pdfPreview
      ? {
          fileSize: pdfPreview.blob.size,
          fileType: pdfPreview.blob.type,
          width: pdfPreview.width,
          height: pdfPreview.height,
        }
      : undefined,
    ...(ids ? { ids } : {}),
  }).catch(noAnswer);
  if (!prep) {
    return { ok: false, reason: newWalkFailureReason(noAnswerReason(caught)), code: ids ? "network" : "server" };
  }
  if (!prep.ok) {
    return { ok: false, reason: shownReason(prep.reason), code: prep.gone ? "gone" : "server" };
  }
  const asset = { walkthroughId: prep.walkthroughId, floorId: prep.floorId, assetId: prep.assetId };
  if (prep.alreadyMade) return { ok: true, ...asset };

  // Step 2: Browser → Storage direct PUT via XHR (gives us upload progress).
  try {
    if (
      pdfPreview &&
      prep.previewPersistence === "persisted" &&
      !prep.previewUpload
    ) {
      throw new Error("PDF preview upload was not prepared.");
    }
    // No link: the server has that file from an earlier send.
    const uploads = [
      {
        uploadUrl: prep.uploadUrl,
        body: file,
        onProgress: (e: ProgressEvent) => {
          if (e.lengthComputable) {
            onProgress?.({
              percent: Math.round((e.loaded / e.total) * 100),
              bytesUploaded: e.loaded,
              bytesTotal: e.total,
            });
          }
        },
      },
      ...(pdfPreview && prep.previewUpload
        ? [
            {
              uploadUrl: prep.previewUpload.uploadUrl,
              body: pdfPreview.blob,
            },
          ]
        : []),
    ];
    await putSignedUploads(uploads.filter((upload) => upload.uploadUrl), signal);
  } catch (err) {
    if (!ids) await cancelFloorAssetUploadAction(asset).catch(() => {});
    return { ok: false, reason: uploadFailureReason("Couldn\u2019t upload this plan", err), code: "network" };
  }

  // Step 3: Server Action registers the asset (sets floors.active_asset_id).
  const finalize = await registerFloorAssetAction(ids ? { ...asset, keepWhenRefused: true } : asset).catch(noAnswer);
  if (!finalize?.ok) {
    if (!ids) await cancelFloorAssetUploadAction(asset).catch(() => {});
    return {
      ok: false,
      reason: finalize ? shownReason(finalize.reason) : noAnswerReason(caught),
      code: finalize || !ids ? "server" : "network",
    };
  }
  // The desktop app does this itself, once the walk no longer waits.
  if (!ids) saveNewWalkPages(file, asset);
  return { ok: true, ...asset };
}

/** Pictures of the plan's pages, for phones; nothing waits for them. */
export function saveNewWalkPages(file: File, made: { walkthroughId: string; floorId: string; assetId: string }) {
  savePdfPageRastersInBackground(file, {
    walkthroughId: made.walkthroughId,
    floorId: made.floorId,
    sourceAssetId: made.assetId,
  });
}

export async function uploadFloorPlanToWalkthrough({
  walkthroughId,
  floorName,
  levelIndex,
  file,
  cameFrom,
  ids,
  onProgress,
}: {
  walkthroughId: string;
  floorName: string;
  levelIndex: number;
  file: File;
  cameFrom?: CameFrom;
  ids?: NewWalkthroughIds;
  onProgress?: (p: UploadProgress) => void;
}): Promise<UploadResult> {
  const converted = await planToStore(file);
  if ("error" in converted) return { ok: false, reason: converted.error, code: "unsupported_format" };
  file = converted.file;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (
    !SUPPORTED_EXTENSIONS.includes(ext as (typeof SUPPORTED_EXTENSIONS)[number])
  ) {
    return {
      ok: false,
      reason: UNSUPPORTED_FILE,
      code: "unsupported_format",
    };
  }
  if (file.size <= 0) {
    return { ok: false, reason: EMPTY_FILE, code: "empty" };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      reason: TOO_LARGE_FILE,
      code: "too_large",
    };
  }
  if (await sniffSvgPrefix(file)) {
    return {
      ok: false,
      reason: UNSUPPORTED_FILE,
      code: "unsupported_format",
    };
  }

  let pdfPreview: PdfFirstPagePreview | null = null;
  if (ext === "pdf") {
    try {
      const { createPdfFirstPagePreview } = await import(
        "./pdf-first-page-preview"
      );
      pdfPreview = await createPdfFirstPagePreview(file);
    } catch (error) {
      const reason = await unreadablePdfReason(file, error);
      return { ok: false, reason, code: blamesTheFile(reason) ? "unsupported_format" : "server" };
    }
  }

  let caught: unknown = null;
  const noAnswer = (error: unknown) => {
    caught = error;
    return null;
  };
  const prep = await createExistingFloorUploadUrlAction({
    walkthroughId,
    floorName,
    levelIndex,
    cameFrom,
    ...(ids ? { ids } : {}),
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type,
    preview: pdfPreview
      ? {
          fileSize: pdfPreview.blob.size,
          fileType: pdfPreview.blob.type,
          width: pdfPreview.width,
          height: pdfPreview.height,
        }
      : undefined,
  }).catch(noAnswer);
  if (!prep) return { ok: false, reason: noAnswerReason(caught), code: "network" };
  if (!prep.ok) {
    return { ok: false, reason: shownReason(prep.reason), code: "server" };
  }

  try {
    if (
      pdfPreview &&
      prep.previewPersistence === "persisted" &&
      !prep.previewUpload
    ) {
      throw new Error("PDF preview upload was not prepared.");
    }
    await putSignedUploads([
      {
        uploadUrl: prep.uploadUrl,
        body: file,
        onProgress: (event) => {
          if (!event.lengthComputable) return;
          onProgress?.({
            percent: Math.round((event.loaded / event.total) * 100),
            bytesUploaded: event.loaded,
            bytesTotal: event.total,
          });
        },
      },
      ...(pdfPreview && prep.previewUpload
        ? [
            {
              uploadUrl: prep.previewUpload.uploadUrl,
              body: pdfPreview.blob,
            },
          ]
        : []),
    ]);
  } catch (err) {
    await cancelExistingFloorAssetUploadAction({
      walkthroughId: prep.walkthroughId,
      floorId: prep.floorId,
      assetId: prep.assetId,
    }).catch(() => {});
    return {
      ok: false,
      reason: uploadFailureReason("Couldn\u2019t upload this plan", err),
      code: "network",
    };
  }

  const finalized = await registerExistingFloorAssetAction({
    walkthroughId: prep.walkthroughId,
    floorId: prep.floorId,
    assetId: prep.assetId,
  }).catch(noAnswer);
  // It may be there all the same, with only the answer lost.
  if (!finalized) return { ok: false, reason: noAnswerReason(caught), code: "network" };
  if (!finalized.ok) {
    await cancelExistingFloorAssetUploadAction({
      walkthroughId: prep.walkthroughId,
      floorId: prep.floorId,
      assetId: prep.assetId,
    }).catch(() => {});
    return { ok: false, reason: finalized.reason, code: "server" };
  }
  savePdfPageRastersInBackground(file, {
    walkthroughId: prep.walkthroughId,
    floorId: prep.floorId,
    sourceAssetId: prep.assetId,
  });

  return {
    ok: true,
    walkthroughId: prep.walkthroughId,
    floorId: prep.floorId,
  };
}
