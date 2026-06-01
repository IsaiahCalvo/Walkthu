import type {
  SearchRectangle,
  SheetEntry,
} from "./floor-rail-model";

type PdfjsModule = typeof import("react-pdf")["pdfjs"];
let pdfjsPromise: Promise<PdfjsModule> | null = null;
let pdfjsResolved: PdfjsModule | null = null;

export type PdfDocumentLike = {
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
  destroy?: () => Promise<void>;
};

type PdfPageLike = {
  getTextContent: () => Promise<{ items?: unknown[] }>;
  getViewport: (input: { scale: number }) => {
    width: number;
    height: number;
    transform: number[];
  };
  render: (input: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number; transform: number[] };
    background?: string;
  }) => { promise: Promise<void>; cancel?: () => void };
};

export type TextItemLike = {
  str?: string;
  width?: number;
  height?: number;
  transform?: number[];
};

export type PageTextData = {
  text: string;
  items: TextItemLike[];
  ranges: Array<{ start: number; end: number; itemIndex: number }>;
  viewportTransform: number[];
};

const PDF_DPI_FACTOR = 96 / 72;
const THUMBNAIL_SCALE = 0.18;
const THUMBNAIL_JPEG_QUALITY = 0.72;

function getPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("react-pdf").then((mod) => {
      mod.pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      pdfjsResolved = mod.pdfjs;
      return mod.pdfjs;
    });
  }
  return pdfjsPromise;
}

function clampFinite(value: number, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

export function normalizeTextItem(item: unknown): TextItemLike | null {
  if (!item || typeof item !== "object") return null;
  const entry = item as Record<string, unknown>;
  const str = typeof entry.str === "string" ? entry.str : "";
  const width = typeof entry.width === "number" ? entry.width : 0;
  const height = typeof entry.height === "number" ? entry.height : 0;
  const transform = Array.isArray(entry.transform)
    ? entry.transform.filter((value): value is number => typeof value === "number")
    : null;
  if (!transform || transform.length < 6) return null;
  return { str, width, height, transform };
}

function transformPdfMatrices(m1: number[], m2: number[]): number[] {
  if (!pdfjsResolved) return [];
  const pdfUtil = pdfjsResolved as unknown as {
    Util: { transform: (left: number[], right: number[]) => number[] };
  };
  return pdfUtil.Util.transform(m1, m2);
}

export function buildRectanglesForMatch(
  pageData: PageTextData,
  matchStart: number,
  matchLength: number,
  transformMatrices = transformPdfMatrices,
): SearchRectangle[] {
  const matchEnd = matchStart + matchLength;
  const rects: SearchRectangle[] = [];

  for (const range of pageData.ranges) {
    if (range.end <= matchStart) continue;
    if (range.start >= matchEnd) break;

    const textItem = pageData.items[range.itemIndex];
    if (!textItem?.str || !textItem.transform) continue;

    const overlapStart = Math.max(range.start, matchStart);
    const overlapEnd = Math.min(range.end, matchEnd);
    const relativeStart = overlapStart - range.start;
    const relativeLength = overlapEnd - overlapStart;
    if (relativeLength <= 0) continue;

    const glyphCount = Math.max(textItem.str.length, 1);
    const horizontalScale = clampFinite(textItem.width ?? 0, glyphCount * 2) / glyphCount;
    const transformed = transformMatrices(pageData.viewportTransform, textItem.transform);
    if (transformed.length < 6) continue;
    const fontHeight =
      Math.hypot(clampFinite(transformed[2]), clampFinite(transformed[3])) ||
      clampFinite(textItem.height ?? 0, 12);

    rects.push({
      x: transformed[4] + horizontalScale * relativeStart,
      y: transformed[5] - fontHeight,
      width: Math.max(horizontalScale * relativeLength, 2),
      height: Math.max(fontHeight, 6),
    });
  }

  return rects;
}

async function loadPdfDocument(
  signedUrl: string,
  cache: Map<string, Promise<PdfDocumentLike>>,
) {
  let promise = cache.get(signedUrl);
  if (!promise) {
    promise = getPdfjs().then(
      (pdfjs) => pdfjs.getDocument(signedUrl).promise as unknown as PdfDocumentLike,
    );
    cache.set(signedUrl, promise);
  }
  return promise;
}

export async function loadPageTextData(
  entry: SheetEntry,
  pdfCache: Map<string, Promise<PdfDocumentLike>>,
  pageCache: Map<string, Promise<PageTextData | null>>,
) {
  if (entry.assetFormat !== "pdf" || !entry.signedUrl) return null;
  let promise = pageCache.get(entry.key);
  if (!promise) {
    promise = (async () => {
      const doc = await loadPdfDocument(entry.signedUrl!, pdfCache);
      const page = await doc.getPage(entry.pageIndex + 1);
      const textContent = await page.getTextContent();
      const viewport = page.getViewport({ scale: PDF_DPI_FACTOR });
      const items = (textContent.items ?? [])
        .map(normalizeTextItem)
        .filter((item): item is TextItemLike => item !== null);
      let text = "";
      const ranges: PageTextData["ranges"] = [];

      items.forEach((item, itemIndex) => {
        const str = item.str ?? "";
        const start = text.length;
        text += str;
        ranges.push({ start, end: start + str.length, itemIndex });
      });

      return { text, items, ranges, viewportTransform: viewport.transform };
    })();
    pageCache.set(entry.key, promise);
  }
  return promise;
}

export async function renderPdfThumbnail(
  entry: SheetEntry,
  pdfCache: Map<string, Promise<PdfDocumentLike>>,
) {
  if (entry.assetFormat !== "pdf" || !entry.signedUrl) return null;
  const doc = await loadPdfDocument(entry.signedUrl, pdfCache);
  const page = await doc.getPage(entry.pageIndex + 1);
  const viewport = page.getViewport({ scale: THUMBNAIL_SCALE });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return null;

  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = viewport.width * dpr;
  canvas.height = viewport.height * dpr;
  context.scale(dpr, dpr);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, viewport.width, viewport.height);

  await page.render({
    canvasContext: context,
    viewport,
    background: "rgb(255, 255, 255)",
  }).promise;

  return {
    src: canvas.toDataURL("image/jpeg", THUMBNAIL_JPEG_QUALITY),
    width: viewport.width,
    height: viewport.height,
  };
}
