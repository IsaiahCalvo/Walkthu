// Browser download orchestration for baked-annotation PDFs. Fetches the stored
// PDF bytes via the existing floor-asset proxy (signed-URL path), bakes the
// normalized annotations into native PDF objects, and hands back a Blob the
// caller triggers a browser download for. Split so the fetch+bake+filename
// logic is unit-testable and only triggerBrowserDownload touches the DOM.

import {
  bakeAnnotationsIntoPdf,
  type RemovalsByPage,
} from "./bake-annotations";
import type { ExportAnnotationsByPage } from "./export-annotation";

export type ExportPdfRequest = {
  /** Proxy URL for the stored PDF bytes (floorAssetFileProxyUrl). */
  sourceUrl: string;
  /** 1-indexed page → normalized annotations to bake. */
  annotationsByPage: ExportAnnotationsByPage;
  /** 1-indexed page → native annotation ids to drop (imported-edit dedupe). */
  removalsByPage?: RemovalsByPage;
  /** Base name for the downloaded file (extension added if missing). */
  fileName: string;
};

export type ExportPdfResult = {
  blob: Blob;
  fileName: string;
  written: number;
  removed: number;
};

/** Fetch-shape dependency so tests can stub the network without a global. */
export type FetchLike = (url: string) => Promise<{
  ok: boolean;
  status: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}>;

/** Ensure a single ".pdf" suffix; strip characters unsafe in a filename. */
export function exportFileName(base: string): string {
  const trimmed = (base ?? "").trim() || "annotated";
  const withoutExt = trimmed.replace(/\.pdf$/i, "");
  const safe = withoutExt.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120);
  return `${safe || "annotated"}.pdf`;
}

/**
 * Fetch + bake into a downloadable Blob. Pure of the DOM — pass a fetch stub
 * in tests. Throws with a human-readable message on fetch failure so the UI
 * can surface it.
 */
export async function buildAnnotatedPdfBlob(
  request: ExportPdfRequest,
  fetchImpl: FetchLike,
): Promise<ExportPdfResult> {
  const response = await fetchImpl(request.sourceUrl);
  if (!response.ok) {
    throw new Error(`Could not load the source PDF (status ${response.status}).`);
  }
  const sourceBytes = new Uint8Array(await response.arrayBuffer());

  const result = await bakeAnnotationsIntoPdf(
    sourceBytes,
    request.annotationsByPage,
    {
      removalsByPage: request.removalsByPage,
      returnAudit: true,
    },
  );
  // returnAudit is always true above, so result is BakeResult.
  const baked = result as {
    bytes: Uint8Array;
    audit: { written: number; removed: number };
  };

  // Copy into a fresh ArrayBuffer so the Blob owns bytes not tied to pdf-lib's
  // internal buffer (which may be a SharedArrayBuffer-backed view).
  const owned = baked.bytes.slice();
  const blob = new Blob([owned], { type: "application/pdf" });
  return {
    blob,
    fileName: exportFileName(request.fileName),
    written: baked.audit.written,
    removed: baked.audit.removed,
  };
}

/**
 * Trigger a browser download for a Blob via a transient anchor. Browser-only;
 * no-ops in a non-DOM environment so a mistaken server call can't crash.
 */
export function triggerBrowserDownload(blob: Blob, fileName: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    // Revoke on the next tick so the click has consumed the URL.
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }
}

/** Fetch, bake, and download in one call (the button's happy path). */
export async function exportAndDownloadPdf(
  request: ExportPdfRequest,
  fetchImpl: FetchLike = fetch,
): Promise<ExportPdfResult> {
  const result = await buildAnnotatedPdfBlob(request, fetchImpl);
  triggerBrowserDownload(result.blob, result.fileName);
  return result;
}
