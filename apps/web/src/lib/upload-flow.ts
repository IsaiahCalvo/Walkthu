"use client";

import {
  cancelFloorAssetUploadAction,
  createSignedUploadUrlAction,
  registerFloorAssetAction,
} from "@/app/actions/walkthrough-upload-actions";

export type UploadProgress = {
  percent: number;
  bytesUploaded: number;
  bytesTotal: number;
};

export type UploadResultErrorCode =
  | "unsupported_format"
  | "too_large"
  | "empty"
  | "network"
  | "server";

export type UploadResult =
  | { ok: true; walkthroughId: string; floorId: string }
  | { ok: false; reason: string; code?: UploadResultErrorCode };

const SUPPORTED_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "heic"] as const;
const MAX_BYTES = 100 * 1024 * 1024;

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

async function sniffSvgPrefix(file: File): Promise<boolean> {
  const head = file.slice(0, 64);
  const buf = await head.arrayBuffer();
  // UTF-8 lossy decode — non-text bytes become replacement chars, which can
  // never satisfy the regex (regex requires `<svg` ASCII bytes near the start).
  const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  return SVG_PREFIX_RE.test(text);
}

export async function uploadAndCreateWalkthrough({
  file,
  onProgress,
}: {
  file: File;
  onProgress: (p: UploadProgress) => void;
}): Promise<UploadResult> {
  // Pre-upload validation (D-08 — fast-fail before any network).
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (ext === "svg") {
    return {
      ok: false,
      reason: "SVG isn't supported yet — try PDF, PNG, JPG, or HEIC",
      code: "unsupported_format",
    };
  }
  if (
    !SUPPORTED_EXTENSIONS.includes(ext as (typeof SUPPORTED_EXTENSIONS)[number])
  ) {
    return {
      ok: false,
      reason: "That file type isn't supported — try PDF, PNG, JPG, or HEIC.",
      code: "unsupported_format",
    };
  }
  if (file.size <= 0) {
    return { ok: false, reason: "Empty file", code: "empty" };
  }
  if (file.size > MAX_BYTES) {
    return {
      ok: false,
      reason: "File too large — 100 MB max.",
      code: "too_large",
    };
  }

  // Belt-and-suspenders: catch SVG content even when the extension/MIME lies.
  // Server-side `registerFloorAssetAction` repeats this check on the uploaded bytes.
  if (await sniffSvgPrefix(file)) {
    return {
      ok: false,
      reason: "SVG files aren't supported. Please upload a PDF, PNG, JPG, or HEIC.",
      code: "unsupported_format",
    };
  }

  // Step 1: Server Action creates metadata rows + returns signed upload URL.
  const prep = await createSignedUploadUrlAction({
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type,
  });
  if (!prep.ok) {
    return { ok: false, reason: prep.reason, code: "server" };
  }

  // Step 2: Browser → Storage direct PUT via XHR (gives us upload progress).
  try {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", prep.uploadUrl, true);
      xhr.setRequestHeader(
        "Content-Type",
        file.type || "application/octet-stream",
      );
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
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
    await cancelFloorAssetUploadAction({
      walkthroughId: prep.walkthroughId,
      floorId: prep.floorId,
      assetId: prep.assetId,
    }).catch(() => {});
    const reason = err instanceof Error ? err.message : "Upload failed";
    return { ok: false, reason, code: "network" };
  }

  // Step 3: Server Action registers the asset (sets floors.active_asset_id).
  const finalize = await registerFloorAssetAction({
    walkthroughId: prep.walkthroughId,
    floorId: prep.floorId,
    assetId: prep.assetId,
  });
  if (!finalize.ok) {
    await cancelFloorAssetUploadAction({
      walkthroughId: prep.walkthroughId,
      floorId: prep.floorId,
      assetId: prep.assetId,
    }).catch(() => {});
    return {
      ok: false,
      reason: `Couldn't open the walkthrough — your file uploaded, try again. (${finalize.reason})`,
      code: "server",
    };
  }

  return {
    ok: true,
    walkthroughId: prep.walkthroughId,
    floorId: prep.floorId,
  };
}
