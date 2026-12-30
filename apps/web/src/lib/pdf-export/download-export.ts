import type { BakeResult } from "./bake-annotations";
import { bakePdfInWorker } from "./bake-in-worker";
import {
  abortedPdfExportError,
  PdfExportError,
  PdfExportWorkerUnavailableError,
  planFileRefused,
  throwIfPdfExportAborted,
} from "./errors";
import type { ExportAnnotationsByPage } from "./export-annotation";
import { PDF_EXPORT_LIMITS } from "./limits";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
import type { FormValueRow } from "@/lib/form-values";
import type { ExportPageLayout } from "./page-layout-export";
import { nativeShellSavesFiles, saveFileThroughNativeShell } from "@/lib/native-shell-window";

export type ExportPdfRequest = {
  sourceUrl: string;
  /** Optional in-memory PDF bytes (e.g. from IndexedDB on /try) to skip fetch(). */
  sourceBytes?: Uint8Array;
  /** The password typed in this visit, for a PDF that asks for one. */
  password?: string;
  annotationsByPage: ExportAnnotationsByPage;
  importedEdits?: readonly ConfirmedImportedPdfAnnotationEdit[];
  pageLayout?: ExportPageLayout;
  /** The walk's own note, printed before the Node notes (KAL-960). */
  walkNote?: string;
  /** What was typed into the PDF's own form fields. */
  formValues?: readonly FormValueRow[];
  fileName: string;
  signal?: AbortSignal;
};

export type ExportPdfResult = {
  blob: Blob;
  fileName: string;
  written: number;
  removed: number;
  updated: number;
};

export type FetchLike = (
  url: string,
  init: { signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  headers?: { get(name: string): string | null };
  body: ReadableStream<Uint8Array> | null;
}>;

export type BakePdfLike = (
  sourceBytes: Uint8Array,
  annotationsByPage: ExportAnnotationsByPage,
  signal?: AbortSignal,
  importedEdits?: readonly ConfirmedImportedPdfAnnotationEdit[],
  pageLayout?: ExportPageLayout,
  walkNote?: string,
  formValues?: readonly FormValueRow[],
) => Promise<BakeResult>;

async function bakePdfOnMainThread(
  sourceBytes: Uint8Array,
  annotationsByPage: ExportAnnotationsByPage,
  signal?: AbortSignal,
  importedEdits?: readonly ConfirmedImportedPdfAnnotationEdit[],
  pageLayout?: ExportPageLayout,
  walkNote?: string,
  formValues?: readonly FormValueRow[],
): Promise<BakeResult> {
  throwIfPdfExportAborted(signal);
  const { bakeAnnotationsIntoPdf } = await import("./bake-annotations");
  throwIfPdfExportAborted(signal);
  return (await bakeAnnotationsIntoPdf(sourceBytes, annotationsByPage, {
    returnAudit: true,
    signal,
    importedEdits,
    pageLayout,
    walkNote,
    formValues,
  })) as BakeResult;
}

/**
 * Runs PDF baking in a module Worker first. If the worker script cannot load
 * or start (for example, a transient edge/network error or SPA HTML fallback
 * for a stale worker URL), retries the worker once and then falls back to
 * lazy main-thread pdf-lib baking using an intact copy of the source bytes.
 */
export async function bakePdfWithWorkerFallback(
  sourceBytes: Uint8Array,
  annotationsByPage: ExportAnnotationsByPage,
  signal?: AbortSignal,
  importedEdits?: readonly ConfirmedImportedPdfAnnotationEdit[],
  pageLayout?: ExportPageLayout,
  {
    runWorker = (
      bytes: Uint8Array,
      annotations: ExportAnnotationsByPage,
      bakeSignal?: AbortSignal,
      edits?: readonly ConfirmedImportedPdfAnnotationEdit[],
      layout?: ExportPageLayout,
      note?: string,
      fields?: readonly FormValueRow[],
    ) => bakePdfInWorker(bytes, annotations, bakeSignal, undefined, edits, layout, note, fields),
    runMainThread = bakePdfOnMainThread,
    walkNote,
    formValues,
  }: {
    runWorker?: BakePdfLike;
    runMainThread?: BakePdfLike;
    walkNote?: string;
    formValues?: readonly FormValueRow[];
  } = {},
): Promise<BakeResult> {
  let lastWorkerError: PdfExportWorkerUnavailableError | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    throwIfPdfExportAborted(signal);
    try {
      // Slice before transferring so `sourceBytes` stays intact if the worker
      // fails to load after `postMessage` detaches the transferred buffer.
      return await runWorker(
        sourceBytes.slice(),
        annotationsByPage,
        signal,
        importedEdits,
        pageLayout,
        walkNote,
        formValues,
      );
    } catch (error) {
      if (!(error instanceof PdfExportWorkerUnavailableError) || signal?.aborted) {
        throw error;
      }
      lastWorkerError = error;
    }
  }

  console.warn(
    "[pdf-export] Worker unavailable after retry; falling back to main-thread export.",
    lastWorkerError?.cause ?? lastWorkerError,
  );
  throwIfPdfExportAborted(signal);
  try {
    return await runMainThread(
      sourceBytes.slice(),
      annotationsByPage,
      signal,
      importedEdits,
      pageLayout,
      walkNote,
      formValues,
    );
  } catch (fallbackError) {
    if (
      fallbackError instanceof PdfExportError ||
      (fallbackError instanceof DOMException && fallbackError.name === "AbortError") ||
      signal?.aborted
    ) {
      throw fallbackError;
    }
    throw new PdfExportError(
      "Could not load the PDF exporter. Reload the page and try again.",
      { cause: fallbackError },
    );
  }
}

const bakePdfInDefaultWorker: BakePdfLike = (
  sourceBytes,
  annotationsByPage,
  signal,
  importedEdits,
  pageLayout,
  walkNote,
  formValues,
) =>
  bakePdfWithWorkerFallback(
    sourceBytes,
    annotationsByPage,
    signal,
    importedEdits,
    pageLayout,
    { walkNote, formValues },
  );

const OBJECT_URL_REVOKE_DELAY_MS = 1_000;

export function exportFileName(base: string): string {
  const trimmed = (base ?? "").trim() || "annotated";
  const withoutExt = trimmed.replace(/\.pdf$/i, "");
  const safe = withoutExt.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120);
  return `${safe || "annotated"}.pdf`;
}

function contentLength(response: { headers?: { get(name: string): string | null } }): number | null {
  const raw = response.headers?.get("content-length");
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

async function readSourceBytes(
  body: ReadableStream<Uint8Array> | null,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  if (!body) throw new PdfExportError("The source PDF response was empty.");
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let rejectAbort: ((reason: unknown) => void) | null = null;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
  });
  const onAbort = () => {
    const reason = signal?.reason ?? abortedPdfExportError();
    rejectAbort?.(reason);
    void reader.cancel(reason).catch(() => {});
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    while (true) {
      throwIfPdfExportAborted(signal);
      const { done, value } = await Promise.race([reader.read(), aborted]);
      throwIfPdfExportAborted(signal);
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > PDF_EXPORT_LIMITS.maxSourceBytes) {
        throw new PdfExportError("The source PDF is too large to export safely.");
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    if (
      error instanceof PdfExportError ||
      (error instanceof DOMException && error.name === "AbortError") ||
      signal?.aborted
    ) {
      throw error;
    }
    throw new PdfExportError(
      "Could not read the source PDF. Check your connection and try again.",
      { cause: error },
    );
  } finally {
    signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function resolveSourceBytes(
  request: ExportPdfRequest,
  fetchImpl: FetchLike,
): Promise<Uint8Array> {
  if (request.sourceBytes) {
    if (request.sourceBytes.byteLength < 1) {
      throw new PdfExportError("The source PDF response was empty.");
    }
    if (request.sourceBytes.byteLength > PDF_EXPORT_LIMITS.maxSourceBytes) {
      throw new PdfExportError("The source PDF is too large to export safely.");
    }
    return request.sourceBytes;
  }

  let response: Awaited<ReturnType<FetchLike>>;
  try {
    response = await fetchImpl(request.sourceUrl, { signal: request.signal });
  } catch (error) {
    if (
      error instanceof PdfExportError ||
      (error instanceof DOMException && error.name === "AbortError") ||
      request.signal?.aborted
    ) {
      throw error;
    }
    throw new PdfExportError(
      "Could not load the source PDF. Check your connection and try again.",
      { cause: error },
    );
  }
  if (request.signal?.aborted) {
    await response.body?.cancel().catch(() => {});
    throwIfPdfExportAborted(request.signal);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new PdfExportError(planFileRefused(response.status));
  }
  const declaredBytes = contentLength(response);
  if (declaredBytes !== null && declaredBytes > PDF_EXPORT_LIMITS.maxSourceBytes) {
    await response.body?.cancel().catch(() => {});
    throw new PdfExportError("The source PDF is too large to export safely.");
  }
  return readSourceBytes(response.body, request.signal);
}

export async function buildAnnotatedPdfBlob(
  request: ExportPdfRequest,
  fetchImpl: FetchLike,
  bakePdf: BakePdfLike = bakePdfInDefaultWorker,
): Promise<ExportPdfResult> {
  throwIfPdfExportAborted(request.signal);
  const { plainPdf } = await import("./plain-pdf");
  const sourceBytes = await plainPdf(await resolveSourceBytes(request, fetchImpl), request.password);
  throwIfPdfExportAborted(request.signal);

  // Canonical Storage bytes are only read through the proxy (or IndexedDB for
  // device files) and are never uploaded or mutated.
  const baked = await bakePdf(
    sourceBytes,
    request.annotationsByPage,
    request.signal,
    request.importedEdits,
    request.pageLayout,
    request.walkNote,
    request.formValues,
  );
  throwIfPdfExportAborted(request.signal);
  const blobBytes =
    baked.bytes.byteOffset === 0 &&
    baked.bytes.byteLength === baked.bytes.buffer.byteLength &&
    baked.bytes.buffer instanceof ArrayBuffer
      ? baked.bytes.buffer
      : baked.bytes.slice().buffer;
  const blob = new Blob([blobBytes], { type: "application/pdf" });
  return {
    blob,
    fileName: exportFileName(request.fileName),
    written: baked.audit.written,
    removed: baked.audit.removed,
    updated: baked.audit.updated,
  };
}

export function triggerBrowserDownload(blob: Blob, fileName: string): () => void {
  if (typeof document === "undefined" || typeof URL === "undefined") return () => {};
  const objectUrl = URL.createObjectURL(blob);
  let revoked = false;
  const revoke = () => {
    if (revoked) return;
    revoked = true;
    URL.revokeObjectURL(objectUrl);
  };
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // WebKit may not consume the object URL until after the click task. One
    // second avoids that race while keeping the lease tightly bounded.
    window.setTimeout(revoke, OBJECT_URL_REVOKE_DELAY_MS);
  } catch (error) {
    revoke();
    throw error;
  }
  return revoke;
}

export async function exportAndDownloadPdf(
  request: ExportPdfRequest,
  fetchImpl: FetchLike = fetch,
): Promise<ExportPdfResult> {
  const result = await buildAnnotatedPdfBlob(request, fetchImpl);
  throwIfPdfExportAborted(request.signal);
  triggerBrowserDownload(result.blob, result.fileName);
  return result;
}

/** How long a print frame and its object URL stay after printing starts.
 * The print dialog reads the document from the frame while it is open. */
const PRINT_FRAME_LEASE_MS = 10 * 60 * 1000;

/** Safari (Mac, iPhone, iPad) prints a PDF in a frame as a blank page, so
 * there the PDF opens in a tab with Safari's own print button instead. */
function framePrintUnreliable(): boolean {
  if (typeof navigator === "undefined") return false;
  const agent = navigator.userAgent;
  const appleTouch =
    /iP(hone|ad|od)/.test(agent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const safari = /Safari\//.test(agent) && !/Chrom(e|ium)|Edg|Firefox|OPR/.test(agent);
  return appleTouch || safari;
}

/**
 * Opens the browser's print dialog for a PDF, as Survey's Print does. The
 * PDF loads in a frame kept off screen; where a frame cannot print it
 * (Safari), it opens in a new tab with the browser's own print button.
 */
export function printPdfBlob(blob: Blob, fileName = "Walkthru.pdf"): () => void {
  if (typeof document === "undefined" || typeof URL === "undefined") return () => {};
  if (nativeShellSavesFiles()) {
    // The phone's share sheet has Print in it.
    void saveFileThroughNativeShell(blob, fileName).then((ok) => {
      if (!ok) window.alert("Couldn’t open Print. Try again.");
    });
    return () => {};
  }
  const objectUrl = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    frame.remove();
    URL.revokeObjectURL(objectUrl);
  };
  const openInTab = () => {
    window.open(objectUrl, "_blank", "noopener");
    window.setTimeout(cleanup, PRINT_FRAME_LEASE_MS);
  };
  if (framePrintUnreliable()) {
    openInTab();
    return cleanup;
  }
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText =
    // Off screen rather than hidden: Chrome does not load the PDF viewer in
    // a hidden frame, and then prints nothing.
    "position:fixed;left:-10000px;top:0;width:800px;height:600px;border:0;";
  frame.onload = () => {
    try {
      const before = document.activeElement;
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      // Left in the frame, every key pressed after printing went to a page
      // nobody sees, so no shortcut worked until a button was clicked.
      window.focus();
      frame.blur();
      if (before instanceof HTMLElement && before !== frame) before.focus({ preventScroll: true });
      window.setTimeout(cleanup, PRINT_FRAME_LEASE_MS);
    } catch {
      frame.remove();
      openInTab();
    }
  };
  frame.src = objectUrl;
  document.body.appendChild(frame);
  return cleanup;
}

export async function exportAndPrintPdf(
  request: ExportPdfRequest,
  fetchImpl: FetchLike = fetch,
): Promise<ExportPdfResult> {
  const result = await buildAnnotatedPdfBlob(request, fetchImpl);
  throwIfPdfExportAborted(request.signal);
  printPdfBlob(result.blob, result.fileName);
  return result;
}
