import { abortedPdfExportError, PdfExportTimeoutError } from "./errors";
import { PDF_EXPORT_LIMITS } from "./limits";

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? abortedPdfExportError();
}

/**
 * Run the entire export pipeline behind one deadline. The caller owns the
 * controller so viewer switches/unmounts can use the same cancellation path.
 */
export async function withPdfExportDeadline<T>(
  controller: AbortController,
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number = PDF_EXPORT_LIMITS.maxTotalMs,
): Promise<T> {
  if (controller.signal.aborted) throw abortReason(controller.signal);

  let rejectAbort!: (reason: unknown) => void;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
  });
  const onAbort = () => rejectAbort(abortReason(controller.signal));
  controller.signal.addEventListener("abort", onAbort, { once: true });
  const timeoutId = setTimeout(() => {
    controller.abort(new PdfExportTimeoutError());
  }, timeoutMs);

  try {
    return await Promise.race([operation(controller.signal), aborted]);
  } finally {
    clearTimeout(timeoutId);
    controller.signal.removeEventListener("abort", onAbort);
  }
}
