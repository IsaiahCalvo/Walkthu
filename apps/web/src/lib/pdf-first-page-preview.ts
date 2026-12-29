import { pdfjsFontOptions, pdfWorkerUrl } from "@/lib/pdfjs-assets";
import { askAgainForPdfReader } from "@/lib/pdf-reader";
export type PdfFirstPagePreview = {
  blob: Blob;
  width: number;
  height: number;
  /** Pages in the whole file (set by createPdfFirstPagePreview). */
  pageCount?: number;
};

const MAX_PREVIEW_EDGE_PX = 1_280;
const MAX_PREVIEW_BYTES = 300 * 1024;
const JPEG_QUALITIES = [0.82, 0.7, 0.58, 0.46, 0.34] as const;
const PREVIEW_EDGE_STEPS = [1_280, 1_088, 896, 704, 512, 384, 256] as const;

export async function createPdfFirstPagePreview(
  file: File,
): Promise<PdfFirstPagePreview> {
  const { pdfjs } = await import("react-pdf");
  // react-pdf sets its own default ("pdf.worker.mjs"), which this app does
  // not serve, so `||=` never took effect and pdf.js fell back to a fake worker.
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  askAgainForPdfReader(pdfjs);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ ...pdfjsFontOptions, data: bytes });
  const document = await loadingTask.promise;
  try {
    const page = await document.getPage(1);
    const natural = page.getViewport({ scale: 1 });
    const renderScale = Math.min(
      2,
      MAX_PREVIEW_EDGE_PX / Math.max(natural.width, natural.height),
    );
    const viewport = page.getViewport({ scale: renderScale });
    const canvas = window.document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const encoded = await encodePdfPreviewCanvas(canvas);
    page.cleanup();
    return { ...encoded, pageCount: document.numPages };
  } finally {
    await document.destroy();
  }
}

export async function encodePdfPreviewCanvas(
  initialCanvas: HTMLCanvasElement,
): Promise<PdfFirstPagePreview> {
  const naturalMaxEdge = Math.max(initialCanvas.width, initialCanvas.height);
  if (naturalMaxEdge <= 0) throw new Error("PDF preview canvas is empty");

  let canvas = initialCanvas;
  for (const edge of PREVIEW_EDGE_STEPS) {
    const targetEdge = Math.min(edge, naturalMaxEdge);
    if (Math.max(canvas.width, canvas.height) !== targetEdge) {
      canvas = resizeCanvas(initialCanvas, targetEdge);
    }
    for (const quality of JPEG_QUALITIES) {
      const blob = await canvasToJpeg(canvas, quality);
      if (
        blob.size > 0 &&
        blob.size <= MAX_PREVIEW_BYTES &&
        Math.max(canvas.width, canvas.height) <= MAX_PREVIEW_EDGE_PX
      ) {
        return { blob, width: canvas.width, height: canvas.height };
      }
    }
  }

  throw new Error("PDF preview could not be bounded safely");
}

function resizeCanvas(source: HTMLCanvasElement, maxEdge: number) {
  const scale = maxEdge / Math.max(source.width, source.height);
  const reduced = window.document.createElement("canvas");
  reduced.width = Math.max(1, Math.round(source.width * scale));
  reduced.height = Math.max(1, Math.round(source.height * scale));
  const context = reduced.getContext("2d", { alpha: false });
  if (!context) throw new Error("Canvas is unavailable");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, reduced.width, reduced.height);
  context.drawImage(source, 0, 0, reduced.width, reduced.height);
  return reduced;
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.type !== "image/jpeg") {
          reject(new Error("PDF preview encoding failed"));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      quality,
    );
  });
}
