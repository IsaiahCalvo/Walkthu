import type { ExportPageLayout } from "./bake-annotations";
import type { BakeResult } from "./bake-annotations";
import { bakePdfInWorker } from "./bake-in-worker";
import {
  abortedPdfExportError,
  PdfExportError,
  throwIfPdfExportAborted,
} from "./errors";
import type { ExportAnnotationsByPage } from "./export-annotation";
import { PDF_EXPORT_LIMITS } from "./limits";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";

export type ExportPdfRequest = {
  copySources?:Readonly<Record<string,Uint8Array>>;
  documentIdentity?: {floorId:string;assetId:string};
  historyRows?: readonly import("@/lib/drawing-history").ViewerHistoryRow[];
  historyAvailable?: boolean;
  format?: "pdf"|"xfdf"|"review"|"print";
  sourceUrl: string;
  pageOrder?: readonly number[];
  pageLayout?: readonly ExportPageLayout[];
  annotationsByPage: ExportAnnotationsByPage;
  importedEdits?: readonly ConfirmedImportedPdfAnnotationEdit[];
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
  pageOrder?: readonly number[],
  pageLayout?: readonly ExportPageLayout[],
  documentIdentity?: {floorId:string;assetId:string},
  copySources?:Readonly<Record<string,Uint8Array>>,
) => Promise<BakeResult>;

const bakePdfInDefaultWorker: BakePdfLike = (
  sourceBytes,
  annotationsByPage,
  signal,
  importedEdits,
  pageOrder,
  pageLayout,
  documentIdentity,
  copySources,
) =>
  bakePdfInWorker(
    sourceBytes,
    annotationsByPage,
    signal,
    undefined,
    importedEdits,
    pageOrder,
    pageLayout,
    documentIdentity,
    copySources,
  );

const OBJECT_URL_REVOKE_DELAY_MS = 1_000;

export function exportFileName(base: string): string {
  const trimmed = (base ?? "").trim() || "annotated";
  const withoutExt = trimmed.replace(/\.pdf$/i, "");
  const safe = withoutExt.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120);
  return `${safe || "annotated"}.pdf`;
}

function contentLength(response: {
  headers?: { get(name: string): string | null };
}): number | null {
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
        throw new PdfExportError(
          "The source PDF is too large to export safely.",
        );
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    throw error;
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

export async function buildAnnotatedPdfBlob(
  request: ExportPdfRequest,
  fetchImpl: FetchLike,
  bakePdf: BakePdfLike = bakePdfInDefaultWorker,
): Promise<ExportPdfResult> {
  throwIfPdfExportAborted(request.signal);
  const response = await fetchImpl(request.sourceUrl, {
    signal: request.signal,
  });
  if (request.signal?.aborted) {
    await response.body?.cancel().catch(() => {});
    throwIfPdfExportAborted(request.signal);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new PdfExportError(
      `Could not load the source PDF (status ${response.status}).`,
    );
  }
  const declaredBytes = contentLength(response);
  if (
    declaredBytes !== null &&
    declaredBytes > PDF_EXPORT_LIMITS.maxSourceBytes
  ) {
    await response.body?.cancel().catch(() => {});
    throw new PdfExportError("The source PDF is too large to export safely.");
  }
  const sourceBytes = await readSourceBytes(response.body, request.signal);
  throwIfPdfExportAborted(request.signal);

  const copySources:Record<string,Uint8Array>={};let sourceTotal=sourceBytes.byteLength;
  for(const edit of request.importedEdits??[]){const origin=edit.copyOrigin;if(!origin||origin.assetId===edit.assetId||copySources[origin.assetId])continue;if(origin.walkthroughId!==edit.walkthroughId)throw new PdfExportError("Copied annotation source scope is invalid.");const response=await fetchImpl(`/api/floor-assets/${encodeURIComponent(origin.assetId)}/file`,{signal:request.signal});if(!response.ok)throw new PdfExportError("Could not load a copied annotation source PDF.");const bytes=await readSourceBytes(response.body,request.signal);sourceTotal+=bytes.byteLength;if(sourceTotal>PDF_EXPORT_LIMITS.maxSourceBytes)throw new PdfExportError("Copied source PDFs are too large to export safely.");copySources[origin.assetId]=bytes;}
  if(request.format ==="xfdf" || request.format==="review"){
    const {buildSidecarResult}=await import("./sidecar-export");
    return buildSidecarResult({...request,copySources},sourceBytes,bakePdf);
  }

  // The worker receives and detaches this local buffer. Canonical Storage bytes
  // are only read through the proxy and are never uploaded or mutated.
  const layoutArgs: [
    pageOrder?: readonly number[],
    pageLayout?: readonly ExportPageLayout[],
    documentIdentity?: {floorId:string;assetId:string},
    copySources?:Readonly<Record<string,Uint8Array>>,
  ] = Object.keys(copySources).length?[request.pageOrder,request.pageLayout,request.documentIdentity,copySources]:request.documentIdentity
    ? [request.pageOrder,request.pageLayout,request.documentIdentity]
    : request.pageLayout?.length
    ? [request.pageOrder, request.pageLayout]
    : request.pageOrder?.length
      ? [request.pageOrder]
      : [];
  const baked = await bakePdf(
    sourceBytes,
    request.annotationsByPage,
    request.signal,
    request.importedEdits,
    ...layoutArgs,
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

export function triggerBrowserDownload(
  blob: Blob,
  fileName: string,
): () => void {
  if (typeof document === "undefined" || typeof URL === "undefined")
    return () => {};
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
  if(request.format==="print")await triggerBrowserPrint(result.blob,request.signal);
  else triggerBrowserDownload(result.blob, result.fileName);
  return result;
}

export async function triggerBrowserPrint(blob:Blob,signal?:AbortSignal):Promise<void>{
 throwIfPdfExportAborted(signal);
 const url=URL.createObjectURL(blob),frame=document.createElement('iframe');
 frame.setAttribute('aria-hidden','true');frame.title='Print annotated PDF';frame.style.cssText='position:fixed;width:1px;height:1px;left:-10000px;top:0;border:0';
 let cleanupTimer:ReturnType<typeof setTimeout>|undefined;
 const cleanup=()=>{if(cleanupTimer)clearTimeout(cleanupTimer);signal?.removeEventListener('abort',cleanup);frame.remove();URL.revokeObjectURL(url);};
 signal?.addEventListener('abort',cleanup,{once:true});
 await new Promise<void>((resolve,reject)=>{
  frame.onload=()=>{try{throwIfPdfExportAborted(signal);if(!frame.contentWindow)throw new Error('Print window unavailable.');frame.contentWindow.addEventListener('afterprint',cleanup,{once:true});frame.contentWindow.focus();frame.contentWindow.print();cleanupTimer=setTimeout(cleanup,120_000);resolve();}catch(error){cleanup();reject(error);}};
  frame.onerror=()=>{cleanup();reject(new PdfExportError('Could not open this PDF for printing.'));};
  frame.src=url;document.body.append(frame);
 });
}
