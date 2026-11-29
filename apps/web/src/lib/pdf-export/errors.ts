export class PdfExportError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PdfExportError";
  }
}

export class PdfExportWorkerUnavailableError extends PdfExportError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PdfExportWorkerUnavailableError";
  }
}

export class UnsupportedPdfExportError extends PdfExportError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "UnsupportedPdfExportError";
  }
}

export class PdfExportTimeoutError extends PdfExportError {
  constructor() {
    super("The PDF export timed out before it could finish safely.");
    this.name = "PdfExportTimeoutError";
  }
}

export function abortedPdfExportError(): DOMException {
  return new DOMException("PDF export canceled.", "AbortError");
}

export function throwIfPdfExportAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortedPdfExportError();
}
