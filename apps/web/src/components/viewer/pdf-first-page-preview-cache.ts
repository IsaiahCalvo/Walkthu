const PDF_FIRST_PAGE_PREVIEW_CACHE = "walkthrough-pdf-first-page-v1";
const PDF_FIRST_PAGE_PREVIEW_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1_000;
const PDF_FIRST_PAGE_PREVIEW_MAX_ENTRIES = 24;
const PDF_FIRST_PAGE_PREVIEW_MAX_EDGE = 1_280;

const CREATED_AT_HEADER = "x-walkthrough-pdf-preview-created-at";
const WIDTH_HEADER = "x-walkthrough-pdf-preview-width";
const HEIGHT_HEADER = "x-walkthrough-pdf-preview-height";

export type PdfFirstPagePreview = {
  src: string;
  width: number;
  height: number;
};

export async function readPdfFirstPagePreview(
  assetId: string,
): Promise<PdfFirstPagePreview | null> {
  if (typeof window === "undefined" || !("caches" in globalThis)) return null;

  try {
    const cache = await globalThis.caches.open(PDF_FIRST_PAGE_PREVIEW_CACHE);
    const request = previewRequest(assetId);
    const response = await cache.match(request);
    if (!response) return null;

    const createdAt = Number(response.headers.get(CREATED_AT_HEADER));
    const width = Number(response.headers.get(WIDTH_HEADER));
    const height = Number(response.headers.get(HEIGHT_HEADER));
    if (
      !Number.isFinite(createdAt) ||
      Date.now() - createdAt > PDF_FIRST_PAGE_PREVIEW_MAX_AGE_MS ||
      !Number.isFinite(width) ||
      width <= 0 ||
      !Number.isFinite(height) ||
      height <= 0
    ) {
      await cache.delete(request);
      return null;
    }

    const blob = await response.blob();
    if (!blob.size) {
      await cache.delete(request);
      return null;
    }
    return { src: URL.createObjectURL(blob), width, height };
  } catch {
    return null;
  }
}

export async function writePdfFirstPagePreview(
  assetId: string,
  sourceCanvas: HTMLCanvasElement,
  naturalSize: { width: number; height: number },
): Promise<void> {
  if (typeof window === "undefined" || !("caches" in globalThis)) return;
  if (
    sourceCanvas.width <= 0 ||
    sourceCanvas.height <= 0 ||
    naturalSize.width <= 0 ||
    naturalSize.height <= 0
  ) {
    return;
  }

  try {
    const previewCanvas = document.createElement("canvas");
    const previewScale = Math.min(
      1,
      PDF_FIRST_PAGE_PREVIEW_MAX_EDGE /
        Math.max(sourceCanvas.width, sourceCanvas.height),
    );
    const width = Math.max(1, Math.round(sourceCanvas.width * previewScale));
    const height = Math.max(1, Math.round(sourceCanvas.height * previewScale));
    previewCanvas.width = width;
    previewCanvas.height = height;
    const context = previewCanvas.getContext("2d", { alpha: false });
    if (!context) return;
    context.drawImage(sourceCanvas, 0, 0, width, height);

    const blob = await canvasToJpeg(previewCanvas);
    previewCanvas.width = 0;
    previewCanvas.height = 0;
    if (!blob) return;
    const cache = await globalThis.caches.open(PDF_FIRST_PAGE_PREVIEW_CACHE);
    const request = previewRequest(assetId);
    await cache.put(
      request,
      new Response(blob, {
        headers: {
          "Content-Type": "image/jpeg",
          [CREATED_AT_HEADER]: String(Date.now()),
          [WIDTH_HEADER]: String(naturalSize.width),
          [HEIGHT_HEADER]: String(naturalSize.height),
        },
      }),
    );
    const keys = await cache.keys();
    const excessEntries = Math.max(
      0,
      keys.length - PDF_FIRST_PAGE_PREVIEW_MAX_ENTRIES,
    );
    await Promise.all(
      keys
        .filter((cachedRequest) => cachedRequest.url !== request.url)
        .slice(0, excessEntries)
        .map((request) => cache.delete(request)),
    );
  } catch {
    // Preview persistence is opportunistic; native PDF rendering remains primary.
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.76);
  });
}

function previewRequest(assetId: string) {
  return new Request(
    new URL(
      `/.walkthrough/pdf-first-page-preview/${encodeURIComponent(assetId)}`,
      window.location.origin,
    ).href,
  );
}
