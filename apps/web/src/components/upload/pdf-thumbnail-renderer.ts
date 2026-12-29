import { pdfjsFontOptions, pdfWorkerUrl } from "@/lib/pdfjs-assets";
import { askAgainForPdfReader } from "@/lib/pdf-reader";
type PdfDocumentTask = {
  promise: Promise<unknown>;
  destroy: () => void;
};

type PdfDocumentProxyLike = {
  getPage(pageNumber: number): Promise<{
    getViewport(options: { scale: number }): { width: number; height: number };
    render(options: {
      canvas: HTMLCanvasElement;
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
    }): { promise: Promise<void> };
  }>;
};

/** The rendered page's long side, in pixels, and its JPEG quality (Survey's). */
export const PDF_THUMBNAIL_LONG_SIDE = 1000;
export const PDF_THUMBNAIL_QUALITY = 0.9;

export async function renderPdfThumbnail(
  url: string,
  onTask: (task: PdfDocumentTask) => void,
) {
  const { pdfjs } = await import("react-pdf");
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  askAgainForPdfReader(pdfjs);
  const task = pdfjs.getDocument({ ...pdfjsFontOptions, url });
  onTask(task);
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
    canvas.width = 1;
    canvas.height = 1;
  }
}
