export class PdfExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfExportError";
  }
}

export class UnsupportedPdfExportError extends PdfExportError {
  constructor(message: string) {
    super(message);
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
