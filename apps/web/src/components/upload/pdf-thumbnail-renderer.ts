import { pdfjsFontOptions, pdfWorkerUrl } from "@/lib/pdfjs-assets";
type PdfDocumentTask = {
  promise: Promise<unknown>;
  destroy: () => void | Promise<void>;
};

type PdfDocumentProxyLike = {
  getPage(pageNumber: number): Promise<{
    getViewport(options: { scale: number }): { width: number; height: number };
    render(options: {
      canvas: HTMLCanvasElement;
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
    }): { promise: Promise<void> };
    cleanup?: () => void;
  }>;
};

/** The rendered page's long side, in pixels, and its JPEG quality (Survey's). */
export const PDF_THUMBNAIL_LONG_SIDE = 1000;
export const PDF_THUMBNAIL_QUALITY = 0.9;
/** Drop a hung getDocument / page.render so the shared Home queue can move on. */
export const PDF_THUMBNAIL_TIMEOUT_MS = 20_000;

let thumbnailTimeoutMs = PDF_THUMBNAIL_TIMEOUT_MS;

/** Test hook: a short timeout so a hung render can be asserted without waiting 20s. */
export function setPdfThumbnailTimeoutMsForTests(ms: number) {
  thumbnailTimeoutMs = ms;
}

async function releasePdfTask(task: PdfDocumentTask) {
  try {
    await task.destroy();
  } catch {
    // Already destroyed, or the worker is gone.
  }
}

async function drawFirstPage(task: PdfDocumentTask) {
  const pdf = (await task.promise) as PdfDocumentProxyLike;
  const page = await pdf.getPage(1);
  const base = page.getViewport({ scale: 1 });
  // Survey's PdfPageThumb (KAL-907): one sharp picture per document, the long
  // side at 1000px, shared by the row and the Preview pane, which CSS scales.
  const scale = PDF_THUMBNAIL_LONG_SIDE / Math.max(base.width, base.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  // White paper under the page, so a transparent page is not drawn black.
  if (typeof context.fillRect === "function") {
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  try {
    await page.render({
      canvas,
      canvasContext: context,
      viewport,
    }).promise;
    return {
      dataUrl: canvas.toDataURL("image/jpeg", PDF_THUMBNAIL_QUALITY),
      width: base.width,
      height: base.height,
    };
  } finally {
    page.cleanup?.();
    canvas.width = 1;
    canvas.height = 1;
  }
}

export async function renderPdfThumbnail(
  url: string,
  onTask: (task: PdfDocumentTask) => void,
  timeoutMs = thumbnailTimeoutMs,
) {
  const { pdfjs } = await import("react-pdf");
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const task = pdfjs.getDocument({ ...pdfjsFontOptions, url });
  onTask(task);
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      void releasePdfTask(task);
      reject(new Error("PDF thumbnail timed out"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      drawFirstPage(task).catch((error: unknown) => {
        if (timedOut) return null;
        throw error;
      }),
      timeout,
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    await releasePdfTask(task);
  }
}
