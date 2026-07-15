export type PdfFirstPagePreview = {
  blob: Blob;
  width: number;
  height: number;
};

const MAX_PREVIEW_EDGE_PX = 1_280;
const MAX_PREVIEW_BYTES = 300 * 1024;
const INITIAL_JPEG_QUALITY = 0.82;
const MIN_JPEG_QUALITY = 0.54;

export async function createPdfFirstPagePreview(
  file: File,
): Promise<PdfFirstPagePreview> {
  const { pdfjs } = await import("react-pdf");
  pdfjs.GlobalWorkerOptions.workerSrc ||= "/pdf.worker.min.mjs";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data: bytes });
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
    const encoded = await encodeBoundedJpeg(canvas);
    page.cleanup();
    return encoded;
  } finally {
    await document.destroy();
  }
}

async function encodeBoundedJpeg(
  initialCanvas: HTMLCanvasElement,
): Promise<PdfFirstPagePreview> {
  let canvas = initialCanvas;
  let quality = INITIAL_JPEG_QUALITY;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const blob = await canvasToJpeg(canvas, quality);
    if (blob.size <= MAX_PREVIEW_BYTES) {
      return { blob, width: canvas.width, height: canvas.height };
    }
    if (quality > MIN_JPEG_QUALITY) {
      quality = Math.max(MIN_JPEG_QUALITY, quality - 0.08);
      continue;
    }

    const reduced = window.document.createElement("canvas");
    reduced.width = Math.max(1, Math.round(canvas.width * 0.86));
    reduced.height = Math.max(1, Math.round(canvas.height * 0.86));
    const context = reduced.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, reduced.width, reduced.height);
    context.drawImage(canvas, 0, 0, reduced.width, reduced.height);
    canvas = reduced;
    quality = INITIAL_JPEG_QUALITY;
  }

  throw new Error("PDF preview could not be bounded safely");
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
