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
  getTextContent: () => Promise<{ items?: unknown[]; styles?: unknown }>;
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
  fontName?: string;
};

export type PageTextStyles = Record<string, { fontFamily?: string }>;

export type PageTextData = {
  text: string;
  items: TextItemLike[];
  ranges: Array<{ start: number; end: number; itemIndex: number }>;
  viewportTransform: number[];
  styles?: PageTextStyles;
};

const PDF_DPI_FACTOR = 96 / 72;
const THUMBNAIL_SCALE = 0.18;
const THUMBNAIL_JPEG_QUALITY = 0.72;

// Highlight geometry heuristics ported from Survey's SearchTextPanel. Ratios
// are relative to the rendered font height so they survive any viewport
// scale; absolute minimums assume a scale-1 viewport, so they get multiplied
// by the viewport scale (our text viewport basis is 96/72).
const TEXT_HIGHLIGHT_MIN_HEIGHT = 5;
const TEXT_HIGHLIGHT_ASCENT_RATIO = 0.74;
const TEXT_HIGHLIGHT_TOP_PAD_RATIO = 0.02;
const TEXT_HIGHLIGHT_BOTTOM_PAD_RATIO = 0.1;
const TEXT_HIGHLIGHT_BOUNDARY_LEFT_PAD_RATIO = 0.015;
const TEXT_HIGHLIGHT_INTERNAL_LEFT_PAD_RATIO = 0.006;
const TEXT_HIGHLIGHT_BOUNDARY_RIGHT_PAD_RATIO = 0.18;
const TEXT_HIGHLIGHT_INTERNAL_RIGHT_PAD_RATIO = 0.035;
const TEXT_HIGHLIGHT_MAX_SIDE_PAD_RATIO = 0.22;

const SEARCH_TEXT_WORD_CHAR_REGEX = /[\p{L}\p{N}\p{M}]/u;

const SEARCH_TEXT_FALLBACK_FONT_FAMILY =
  'Helvetica, Arial, "Liberation Sans", sans-serif';

export type TextMeasurer = (font: string, text: string) => number | null;

let searchTextMeasureContext: CanvasRenderingContext2D | null | undefined;

function getSearchTextMeasureContext() {
  if (typeof document === "undefined") return null;
  if (searchTextMeasureContext === undefined) {
    searchTextMeasureContext = document
      .createElement("canvas")
      .getContext("2d");
  }
  return searchTextMeasureContext;
}

export const measureTextWidthWithCanvas: TextMeasurer = (font, text) => {
  const ctx = getSearchTextMeasureContext();
  if (!ctx || !font || !text) return null;
  try {
    ctx.font = font;
    const width = ctx.measureText(text).width;
    return Number.isFinite(width) && width > 0 ? width : null;
  } catch {
    return null;
  }
};

function isSearchTextWordChar(char: string) {
  return char.length > 0 && SEARCH_TEXT_WORD_CHAR_REGEX.test(char);
}

export function resolveTextSegmentContext(
  itemText: string,
  relativeStart: number,
  relativeLength: number,
) {
  const segmentEnd = relativeStart + relativeLength;
  const previousChar = relativeStart > 0 ? itemText.slice(relativeStart - 1, relativeStart) : "";
  const nextChar = segmentEnd < itemText.length ? itemText.slice(segmentEnd, segmentEnd + 1) : "";
  return {
    startsAtBoundary: !isSearchTextWordChar(previousChar),
    endsAtBoundary: !isSearchTextWordChar(nextChar),
  };
}

function resolveTextHighlightPad(
  fontHeight: number,
  ratio: number,
  minimum: number,
  viewportScale: number,
) {
  const maxSidePad = Math.max(
    viewportScale,
    fontHeight * TEXT_HIGHLIGHT_MAX_SIDE_PAD_RATIO,
  );
  return Math.min(
    Math.max(minimum * viewportScale, fontHeight * ratio),
    maxSidePad,
  );
}

// Measures how far into the item the matched segment starts and how wide it
// is, using canvas measureText prefix/width ratios against the item's full
// advance width. Falls back to the average glyph advance when measurement is
// unavailable (SSR, blank text, zero widths).
export function resolveTextSegmentAdvance({
  itemText,
  itemWidth,
  fontHeight,
  glyphCount,
  relativeStart,
  relativeLength,
  fontFamily,
  measureTextWidth,
}: {
  itemText: string;
  itemWidth: number;
  fontHeight: number;
  glyphCount: number;
  relativeStart: number;
  relativeLength: number;
  fontFamily?: string;
  measureTextWidth: TextMeasurer;
}): { start: number; width: number; method: "average" | "canvas-ratio" } {
  const fallbackScale = itemWidth / glyphCount;
  const fallback = {
    start: fallbackScale * relativeStart,
    width: Math.max(fallbackScale * relativeLength, 2),
    method: "average" as const,
  };

  if (!itemText || relativeStart < 0 || relativeLength <= 0) return fallback;

  const fontSize = Math.max(1, clampFinite(fontHeight, 12) || 12);
  const family =
    fontFamily && fontFamily.trim() ? fontFamily : SEARCH_TEXT_FALLBACK_FONT_FAMILY;
  const font = `${fontSize}px ${family}`;
  const fullWidth = measureTextWidth(font, itemText);
  if (!fullWidth) return fallback;

  const prefixText = itemText.slice(0, relativeStart);
  const prefixWidth = prefixText ? measureTextWidth(font, prefixText) ?? NaN : 0;
  const segmentEndWidth = measureTextWidth(
    font,
    itemText.slice(0, relativeStart + relativeLength),
  );
  const matchWidth = Number.isFinite(segmentEndWidth)
    ? (segmentEndWidth as number) - prefixWidth
    : measureTextWidth(font, itemText.slice(relativeStart, relativeStart + relativeLength)) ??
      NaN;

  if (!Number.isFinite(prefixWidth) || !Number.isFinite(matchWidth) || matchWidth <= 0) {
    return fallback;
  }

  const startRatio = Math.max(0, Math.min(prefixWidth / fullWidth, 1));
  const widthRatio = Math.max(0, Math.min(matchWidth / fullWidth, 1 - startRatio));

  return {
    start: itemWidth * startRatio,
    width: Math.max(itemWidth * widthRatio, 2),
    method: "canvas-ratio",
  };
}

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
  const fontName = typeof entry.fontName === "string" ? entry.fontName : undefined;
  return { str, width, height, transform, fontName };
}

export function normalizeTextStyles(styles: unknown): PageTextStyles {
  if (!styles || typeof styles !== "object") return {};
  const normalized: PageTextStyles = {};
  for (const [fontName, style] of Object.entries(styles as Record<string, unknown>)) {
    if (!style || typeof style !== "object") continue;
    const fontFamily = (style as Record<string, unknown>).fontFamily;
    if (typeof fontFamily === "string" && fontFamily.trim()) {
      normalized[fontName] = { fontFamily };
    }
  }
  return normalized;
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
  measureTextWidth: TextMeasurer = measureTextWidthWithCanvas,
): SearchRectangle[] {
  const matchEnd = matchStart + matchLength;
  const rects: SearchRectangle[] = [];
  // Uniform scale magnitude of the viewport (rotation-safe: hypot of the
  // first matrix column is the scale for any 90-degree page rotation).
  const viewportScale =
    Math.hypot(
      clampFinite(pageData.viewportTransform[0] ?? 0),
      clampFinite(pageData.viewportTransform[1] ?? 0),
    ) || 1;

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

    const transformed = transformMatrices(pageData.viewportTransform, textItem.transform);
    if (transformed.length < 6) continue;

    const glyphCount = Math.max(textItem.str.length, 1);
    // item.width is in page units (scale 1); positions in `transformed` are
    // in viewport pixels, so the advance width needs the same scale.
    const itemWidth =
      clampFinite(textItem.width ?? 0, 0) * viewportScale || glyphCount * 2;
    const fontHeight =
      Math.hypot(clampFinite(transformed[2]), clampFinite(transformed[3])) ||
      clampFinite(textItem.height ?? 0, 12) * viewportScale ||
      12;

    const fontFamily = textItem.fontName
      ? pageData.styles?.[textItem.fontName]?.fontFamily
      : undefined;
    const segmentAdvance = resolveTextSegmentAdvance({
      itemText: textItem.str,
      itemWidth,
      fontHeight,
      glyphCount,
      relativeStart,
      relativeLength,
      fontFamily,
      measureTextWidth,
    });

    const segmentContext = resolveTextSegmentContext(
      textItem.str,
      relativeStart,
      relativeLength,
    );
    const topPad = Math.max(0.35 * viewportScale, fontHeight * TEXT_HIGHLIGHT_TOP_PAD_RATIO);
    const bottomPad = Math.max(viewportScale, fontHeight * TEXT_HIGHLIGHT_BOTTOM_PAD_RATIO);
    const leftPad = segmentContext.startsAtBoundary
      ? resolveTextHighlightPad(fontHeight, TEXT_HIGHLIGHT_BOUNDARY_LEFT_PAD_RATIO, 0.25, viewportScale)
      : resolveTextHighlightPad(fontHeight, TEXT_HIGHLIGHT_INTERNAL_LEFT_PAD_RATIO, 0.08, viewportScale);
    const rightPad = segmentContext.endsAtBoundary
      ? resolveTextHighlightPad(fontHeight, TEXT_HIGHLIGHT_BOUNDARY_RIGHT_PAD_RATIO, 0.75, viewportScale)
      : resolveTextHighlightPad(fontHeight, TEXT_HIGHLIGHT_INTERNAL_RIGHT_PAD_RATIO, 0.12, viewportScale);

    // Project the padded glyph box through the combined matrix directions so
    // rotated pages (and rotated labels) get a correct covering rectangle
    // instead of assuming the advance runs along screen-x.
    const advanceLen = Math.hypot(clampFinite(transformed[0]), clampFinite(transformed[1]));
    const advanceUnit: [number, number] =
      advanceLen > 0
        ? [transformed[0] / advanceLen, transformed[1] / advanceLen]
        : [1, 0];
    const upLen = Math.hypot(clampFinite(transformed[2]), clampFinite(transformed[3]));
    const upUnit: [number, number] =
      upLen > 0 ? [transformed[2] / upLen, transformed[3] / upLen] : [0, -1];

    const startOffset = segmentAdvance.start - leftPad;
    const endOffset = segmentAdvance.start + Math.max(segmentAdvance.width, 2) + rightPad;
    const ascent = fontHeight * TEXT_HIGHLIGHT_ASCENT_RATIO + topPad;
    const descent = fontHeight * (1 - TEXT_HIGHLIGHT_ASCENT_RATIO) + bottomPad;

    const baseX = transformed[4];
    const baseY = transformed[5];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const offset of [startOffset, endOffset]) {
      for (const rise of [ascent, -descent]) {
        const cornerX = baseX + advanceUnit[0] * offset + upUnit[0] * rise;
        const cornerY = baseY + advanceUnit[1] * offset + upUnit[1] * rise;
        minX = Math.min(minX, cornerX);
        minY = Math.min(minY, cornerY);
        maxX = Math.max(maxX, cornerX);
        maxY = Math.max(maxY, cornerY);
      }
    }

    rects.push({
      x: minX,
      y: minY,
      width: Math.max(maxX - minX, 2),
      height: Math.max(maxY - minY, TEXT_HIGHLIGHT_MIN_HEIGHT * viewportScale),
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

      return {
        text,
        items,
        ranges,
        viewportTransform: viewport.transform,
        styles: normalizeTextStyles(textContent.styles),
      };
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
