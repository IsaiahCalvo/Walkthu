import type { BakeAudit, BakeResult } from "./bake-annotations";
import {
  abortedPdfExportError,
  PdfExportError,
  PdfExportWorkerUnavailableError,
} from "./errors";
import type { ExportAnnotationsByPage } from "./export-annotation";
import {
  PDF_EXPORT_GENERATED_OBJECTS_PER_ANNOTATION,
  PDF_EXPORT_LIMITS,
} from "./limits";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
import type { FormValueRow } from "@/lib/form-values";
import type { ExportPageLayout } from "./page-layout-export";

type WorkerResult =
  | { ok: true; bytes: Uint8Array; audit: BakeAudit }
  | { ok: false; message: string };

export type PdfBakeWorkerPort = {
  postMessage(message: unknown, transfer: Transferable[]): void;
  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  addEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
  addEventListener(type: "messageerror", listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
  removeEventListener(type: "messageerror", listener: (event: MessageEvent<unknown>) => void): void;
  terminate(): void;
};

export type PdfBakeWorkerFactory = () => PdfBakeWorkerPort;

function createPdfBakeWorker(): PdfBakeWorkerPort {
  return new Worker(new URL("./pdf-export.worker.ts", import.meta.url), {
    type: "module",
    name: "walkthru-pdf-export",
  });
}

function describeWorkerErrorEvent(event?: ErrorEvent): unknown {
  if (!event) return undefined;
  if (event.error !== undefined && event.error !== null) return event.error;
  const parts = [
    typeof event.message === "string" && event.message.trim() ? event.message.trim() : null,
    typeof event.filename === "string" && event.filename.trim()
      ? `${event.filename}${event.lineno ? `:${event.lineno}` : ""}`
      : null,
  ].filter(Boolean);
  return parts.length > 0 ? new Error(parts.join(" @ ")) : event;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseWorkerResult(value: unknown): WorkerResult | null {
  if (!isRecord(value) || typeof value.ok !== "boolean") return null;
  if (value.ok === false) {
    return typeof value.message === "string" && value.message.length <= 500
      ? { ok: false, message: value.message }
      : null;
  }
  if (
    !(value.bytes instanceof Uint8Array) ||
    value.bytes.byteLength < 1 ||
    value.bytes.byteLength > PDF_EXPORT_LIMITS.maxOutputBytes
  ) {
    return null;
  }
  const audit = value.audit;
  if (
    !isRecord(audit) ||
    !Number.isSafeInteger(audit.totalConsidered) ||
    Number(audit.totalConsidered) < 0 ||
    Number(audit.totalConsidered) *
      PDF_EXPORT_GENERATED_OBJECTS_PER_ANNOTATION >
      PDF_EXPORT_LIMITS.maxGeneratedObjects ||
    !Number.isSafeInteger(audit.written) ||
    Number(audit.written) < 0 ||
    audit.written !== audit.totalConsidered ||
    !Number.isSafeInteger(audit.removed) ||
    Number(audit.removed) < 0 ||
    Number(audit.removed) > PDF_EXPORT_LIMITS.maxSourceNativeAnnotations ||
    !Number.isSafeInteger(audit.updated) ||
    Number(audit.updated) < 0 ||
    Number(audit.updated) > PDF_EXPORT_LIMITS.maxAnnotations ||
    !isRecord(audit.bySubtype)
  ) {
    return null;
  }
  const subtypeCounts = Object.values(audit.bySubtype);
  if (
    subtypeCounts.some(
      (count) => !Number.isSafeInteger(count) || Number(count) < 0,
    ) ||
    subtypeCounts.reduce<number>((sum, count) => sum + Number(count), 0) !== audit.written
  ) {
    return null;
  }
  return {
    ok: true,
    bytes: value.bytes,
    audit: audit as unknown as BakeAudit,
  };
}

export function bakePdfInWorker(
  sourceBytes: Uint8Array,
  annotationsByPage: ExportAnnotationsByPage,
  signal?: AbortSignal,
  createWorker: PdfBakeWorkerFactory = createPdfBakeWorker,
  importedEdits: readonly ConfirmedImportedPdfAnnotationEdit[] = [],
  pageLayout?: ExportPageLayout,
  walkNote?: string,
  formValues?: readonly FormValueRow[],
): Promise<BakeResult> {
  if (signal?.aborted) return Promise.reject(abortedPdfExportError());

  return new Promise((resolve, reject) => {
    let worker: PdfBakeWorkerPort;
    try {
      worker = createWorker();
    } catch (error) {
      reject(
        new PdfExportWorkerUnavailableError(
          "This browser cannot start a safe PDF export.",
          { cause: error },
        ),
      );
      return;
    }
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onAbort);
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      worker.removeEventListener("messageerror", onMessageError);
      worker.terminate();
      callback();
    };
    const onAbort = () => finish(() => reject(abortedPdfExportError()));
    const onMessage = (event: MessageEvent<unknown>) => {
      const result = parseWorkerResult(event.data);
      finish(() => {
        if (!result) {
          reject(new PdfExportError("The PDF export worker returned invalid data."));
        } else if (result.ok) {
          resolve({ bytes: result.bytes, audit: result.audit });
        } else {
          reject(new PdfExportError(result.message));
        }
      });
    };
    const onError = (event: ErrorEvent) =>
      finish(() =>
        reject(
          new PdfExportWorkerUnavailableError("The PDF export worker failed.", {
            cause: describeWorkerErrorEvent(event),
          }),
        ),
      );
    const onMessageError = () => finish(() => reject(
      new PdfExportError("The PDF export worker returned unreadable data."),
    ));
    const timeoutId = setTimeout(() => finish(() => reject(
      new PdfExportError("The PDF took too long to export safely."),
    )), PDF_EXPORT_LIMITS.maxBakeMs);

    signal?.addEventListener("abort", onAbort, { once: true });
    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.addEventListener("messageerror", onMessageError);
    const transferable =
      sourceBytes.byteOffset === 0 &&
      sourceBytes.byteLength === sourceBytes.buffer.byteLength
        ? sourceBytes
        : sourceBytes.slice();
    try {
      worker.postMessage(
        { sourceBytes: transferable.buffer, annotationsByPage, importedEdits, pageLayout, walkNote, formValues },
        [transferable.buffer],
      );
    } catch (error) {
      finish(() =>
        reject(
          new PdfExportWorkerUnavailableError("The PDF export worker could not start.", {
            cause: error,
          }),
        ),
      );
    }
  });
}
