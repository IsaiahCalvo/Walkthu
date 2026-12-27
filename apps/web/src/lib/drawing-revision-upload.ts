"use client";

import { EMPTY_FILE, TOO_LARGE_FILE, unreadablePdfReason } from "@/lib/plan-file-words";
import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import {
  cancelDrawingRevisionAction,
  finishDrawingRevisionAction,
  startDrawingRevisionAction,
} from "@/app/actions/drawing-revision-actions";
import type { PdfFirstPagePreview } from "./pdf-first-page-preview";
import { savePdfPageRastersInBackground } from "./pdf-page-rasters-background";
import { putSignedUploads, sniffSvgPrefix } from "./upload-flow";

const SUPPORTED = ["pdf", "png", "jpg", "jpeg", "webp"];

export type DrawingRevisionUploadResult =
  | { ok: true; version: number }
  | { ok: false; reason: string };

/**
 * Uploads a new version of one drawing (KAL-600). The old file is kept; the
 * new one becomes current only once both files are checked on the server.
 */
export async function uploadDrawingRevision({
  walkthroughId,
  floorId,
  file,
  onProgress,
}: {
  walkthroughId: string;
  floorId: string;
  file: File;
  onProgress?: (percent: number) => void;
}): Promise<DrawingRevisionUploadResult> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!SUPPORTED.includes(ext)) {
    return { ok: false, reason: "That file type isn’t supported — try PDF, PNG or JPG." };
  }
  if (file.size <= 0) return { ok: false, reason: EMPTY_FILE };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, reason: TOO_LARGE_FILE };
  if (await sniffSvgPrefix(file)) {
    return { ok: false, reason: "SVG files aren’t supported. Try PDF, PNG or JPG." };
  }

  let preview: PdfFirstPagePreview | null = null;
  if (ext === "pdf") {
    try {
      const { createPdfFirstPagePreview } = await import("./pdf-first-page-preview");
      preview = await createPdfFirstPagePreview(file);
    } catch (error) {
      console.warn("[drawing-revision:pdf-read-failed]", error);
      return { ok: false, reason: await unreadablePdfReason(file, error) };
    }
  }
  const pageCount = preview ? (preview.pageCount ?? 0) : 1;
  if (pageCount < 1) return { ok: false, reason: "Couldn’t read this PDF. Try the file again." };

  const start = await startDrawingRevisionAction({
    walkthroughId,
    floorId,
    fileName: file.name,
    fileSize: file.size,
    fileType: file.type,
    preview: preview
      ? {
          fileSize: preview.blob.size,
          fileType: preview.blob.type,
          width: preview.width,
          height: preview.height,
        }
      : undefined,
  });
  if (!start.ok) return start;
  const ref = { walkthroughId, floorId, assetId: start.assetId };

  try {
    if (preview && !start.previewUpload) throw new Error("PDF preview upload was not prepared.");
    await putSignedUploads([
      {
        uploadUrl: start.uploadUrl,
        body: file,
        onProgress: (event) => {
          if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
        },
      },
      ...(preview && start.previewUpload
        ? [{ uploadUrl: start.previewUpload.uploadUrl, body: preview.blob }]
        : []),
    ]);
  } catch (error) {
    await cancelDrawingRevisionAction(ref).catch(() => undefined);
    return { ok: false, reason: error instanceof Error ? error.message : "Upload failed" };
  }

  const finished = await finishDrawingRevisionAction({ ...ref, pageCount });
  if (finished.ok && pageCount > 1) {
    savePdfPageRastersInBackground(file, { walkthroughId, floorId, sourceAssetId: ref.assetId });
  }
  return finished;
}
