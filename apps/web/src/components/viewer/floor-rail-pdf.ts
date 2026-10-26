import type { SearchRectangle, SheetEntry } from "./floor-rail-model";

type PdfjsModule = (typeof import("react-pdf"))["pdfjs"];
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
  hasEOL?: boolean;
};

export type PageTextStyles = Record<string, { fontFamily?: string }>;

export type PageTextData = {
  text: string;
  items: TextItemLike[];
  ranges: Array<{ start: number; end: number; itemIndex: number; textDivIndex?: number }>;
  viewportTransform: number[];
  styles?: PageTextStyles;
};

const PDF_DPI_FACTOR = 96 / 72;
const THUMBNAIL_MAX_PIXEL_SCALE=1;
const THUMBNAIL_BOX_MAX=200;
const THUMBNAIL_JPEG_QUALITY = 0.72;

// These ratios pad measured glyph bounds enough to remain legible across
// PDF fonts while scaling with the rendered text instead of CSS pixels.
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
// A single PDF text item can contain thousands of characters. After this
// fixed native-work budget, geometry falls back to average glyph advances.
const MAX_CANVAS_MEASUREMENTS_PER_TEXT_ITEM = 256;

export type TextMeasurer = (font: string, text: string) => number | null;

type TextMeasurementCache = Map<string, number | null>;

let searchTextMeasureContext: CanvasRenderingContext2D | null | undefined;
const searchTextMeasurementCaches = new WeakMap<
  TextItemLike,
  WeakMap<TextMeasurer, TextMeasurementCache>
>();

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
  const context = getSearchTextMeasureContext();
  if (!context || !font || !text) return null;
  try {
    context.font = font;
    const width = context.measureText(text).width;
    return Number.isFinite(width) && width > 0 ? width : null;
  } catch {
    return null;
  }
};

function getTextMeasurementCache(
  textItem: TextItemLike,
  measureTextWidth: TextMeasurer,
) {
  let cachesByMeasurer = searchTextMeasurementCaches.get(textItem);
  if (!cachesByMeasurer) {
    cachesByMeasurer = new WeakMap();
    searchTextMeasurementCaches.set(textItem, cachesByMeasurer);
  }
  let cache = cachesByMeasurer.get(measureTextWidth);
  if (!cache) {
    cache = new Map();
    cachesByMeasurer.set(measureTextWidth, cache);
  }
  return cache;
}

function measureTextWidthCached(
  measureTextWidth: TextMeasurer,
  cache: TextMeasurementCache | undefined,
  font: string,
  text: string,
) {
  if (!cache) return measureTextWidth(font, text);
  const key = `${font}\u0000${text}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  if (cache.size >= MAX_CANVAS_MEASUREMENTS_PER_TEXT_ITEM) return null;
  const width = measureTextWidth(font, text);
  cache.set(key, width);
  return width;
}

function isSearchTextWordChar(char: string) {
  return char.length > 0 && SEARCH_TEXT_WORD_CHAR_REGEX.test(char);
}

function resolveTextSegmentContext(
  itemText: string,
  relativeStart: number,
  relativeLength: number,
) {
  const segmentEnd = relativeStart + relativeLength;
  const previousChar =
    relativeStart > 0 ? itemText.slice(relativeStart - 1, relativeStart) : "";
  const nextChar =
    segmentEnd < itemText.length
      ? itemText.slice(segmentEnd, segmentEnd + 1)
      : "";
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

// Canvas measurement preserves proportional advances. PDF item width remains
// the source of truth, so browser font differences affect only the ratios.
export function resolveTextSegmentAdvance({
  itemText,
  itemWidth,
  fontHeight,
  glyphCount,
  relativeStart,
  relativeLength,
  fontFamily,
  measureTextWidth,
  measurementCache,
}: {
  itemText: string;
  itemWidth: number;
  fontHeight: number;
  glyphCount: number;
  relativeStart: number;
  relativeLength: number;
  fontFamily?: string;
  measureTextWidth: TextMeasurer;
  measurementCache?: TextMeasurementCache;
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
    fontFamily && fontFamily.trim()
      ? fontFamily
      : SEARCH_TEXT_FALLBACK_FONT_FAMILY;
  const font = `${fontSize}px ${family}`;
  const measure = (text: string) =>
    measureTextWidthCached(measureTextWidth, measurementCache, font, text);
  const fullWidth = measure(itemText);
  if (!fullWidth) return fallback;

  const prefixText = itemText.slice(0, relativeStart);
  const prefixWidth = prefixText ? (measure(prefixText) ?? NaN) : 0;
  const segmentEndWidth = measure(
    itemText.slice(0, relativeStart + relativeLength),
  );
  const matchWidth = Number.isFinite(segmentEndWidth)
    ? (segmentEndWidth as number) - prefixWidth
    : (measure(itemText.slice(relativeStart, relativeStart + relativeLength)) ??
      NaN);

  if (
    !Number.isFinite(prefixWidth) ||
    !Number.isFinite(matchWidth) ||
    matchWidth <= 0
  ) {
    return fallback;
  }

  const startRatio = Math.max(0, Math.min(prefixWidth / fullWidth, 1));
  const widthRatio = Math.max(
    0,
    Math.min(matchWidth / fullWidth, 1 - startRatio),
  );
  return {
    start: itemWidth * startRatio,
    width: Math.max(itemWidth * widthRatio, 2),
    method: "canvas-ratio",
  };
}

export function getPdfjs(): Promise<PdfjsModule> {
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
    ? entry.transform.filter(
        (value): value is number => typeof value === "number",
      )
    : null;
  if (!transform || transform.length < 6) return null;
  const fontName =
    typeof entry.fontName === "string" ? entry.fontName : undefined;
  return { str, width, height, transform, fontName, ...(entry.hasEOL === true ? {hasEOL: true} : {}) };
}

// Source utils/searchMatchNavigation.js: preserve fragments within a word,
// but separate native line breaks and visibly distinct drawing labels.
export function needsTextItemSeparator(previous: TextItemLike, next: TextItemLike) {
  const prevStr = previous.str ?? "", nextStr = next.str ?? "";
  if (!prevStr || !nextStr || /\s$/.test(prevStr) || /^\s/.test(nextStr)) return false;
  if (previous.hasEOL) return true;
  const pt = previous.transform, nt = next.transform;
  if (!pt || !nt) return false;
  const fontHeight = Math.max(1, Math.abs(clampFinite(previous.height ?? 0)) || Math.hypot(clampFinite(pt[2]), clampFinite(pt[3])) || 1);
  if (Math.abs(clampFinite(nt[5]) - clampFinite(pt[5])) > fontHeight * 0.5) return true;
  const gap = clampFinite(nt[4]) - (clampFinite(pt[4]) + clampFinite(previous.width ?? 0));
  return gap > fontHeight * 0.2 || gap < -fontHeight * 0.5;
}

export function normalizeTextStyles(styles: unknown): PageTextStyles {
  if (!styles || typeof styles !== "object") return {};
  const normalized: PageTextStyles = {};
  for (const [fontName, style] of Object.entries(
    styles as Record<string, unknown>,
  )) {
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

// Source SearchTextPanel resolves the unpadded line height in PDF points.
export function resolveMatchLineHeight(pageData: PageTextData, matchStart: number, matchLength: number): number | null {
  const matchEnd = matchStart + matchLength;
  let height = 0;
  for (const range of pageData.ranges) {
    if (range.end <= matchStart) continue;
    if (range.start >= matchEnd) break;
    const item = pageData.items[range.itemIndex];
    const itemHeight = Math.abs(Number(item?.height)) ||
      Math.hypot(Number(item?.transform?.[2]) || 0, Number(item?.transform?.[3]) || 0);
    if (Number.isFinite(itemHeight)) height = Math.max(height, itemHeight);
  }
  return height > 0 ? Math.round(height * 100) / 100 : null;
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
  // Magnitude stays correct for the 90-degree viewport matrices PDF.js emits.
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

    const transformed = transformMatrices(
      pageData.viewportTransform,
      textItem.transform,
    );
    if (transformed.length < 6) continue;
    const glyphCount = Math.max(textItem.str.length, 1);
    const itemWidth =
      clampFinite(textItem.width ?? 0) * viewportScale || glyphCount * 2;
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
      measurementCache: getTextMeasurementCache(textItem, measureTextWidth),
    });
    const segmentContext = resolveTextSegmentContext(
      textItem.str,
      relativeStart,
      relativeLength,
    );
    const topPad = Math.max(
      0.35 * viewportScale,
      fontHeight * TEXT_HIGHLIGHT_TOP_PAD_RATIO,
    );
    const bottomPad = Math.max(
      viewportScale,
      fontHeight * TEXT_HIGHLIGHT_BOTTOM_PAD_RATIO,
    );
    const leftPad = segmentContext.startsAtBoundary
      ? resolveTextHighlightPad(
          fontHeight,
          TEXT_HIGHLIGHT_BOUNDARY_LEFT_PAD_RATIO,
          0.25,
          viewportScale,
        )
      : resolveTextHighlightPad(
          fontHeight,
          TEXT_HIGHLIGHT_INTERNAL_LEFT_PAD_RATIO,
          0.08,
          viewportScale,
        );
    const rightPad = segmentContext.endsAtBoundary
      ? resolveTextHighlightPad(
          fontHeight,
          TEXT_HIGHLIGHT_BOUNDARY_RIGHT_PAD_RATIO,
          0.75,
          viewportScale,
        )
      : resolveTextHighlightPad(
          fontHeight,
          TEXT_HIGHLIGHT_INTERNAL_RIGHT_PAD_RATIO,
          0.12,
          viewportScale,
        );

    // Project all corners through the text axes. This avoids assuming that
    // advance is screen-x and ascent is screen-y on rotated pages.
    const advanceLength = Math.hypot(
      clampFinite(transformed[0]),
      clampFinite(transformed[1]),
    );
    const advanceUnit: [number, number] =
      advanceLength > 0
        ? [transformed[0] / advanceLength, transformed[1] / advanceLength]
        : [1, 0];
    const upLength = Math.hypot(
      clampFinite(transformed[2]),
      clampFinite(transformed[3]),
    );
    const upUnit: [number, number] =
      upLength > 0
        ? [transformed[2] / upLength, transformed[3] / upLength]
        : [0, -1];
    const startOffset = segmentAdvance.start - leftPad;
    const endOffset =
      segmentAdvance.start + Math.max(segmentAdvance.width, 2) + rightPad;
    const ascent = fontHeight * TEXT_HIGHLIGHT_ASCENT_RATIO + topPad;
    const descent = fontHeight * (1 - TEXT_HIGHLIGHT_ASCENT_RATIO) + bottomPad;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const offset of [startOffset, endOffset]) {
      for (const rise of [ascent, -descent]) {
        const x = transformed[4] + advanceUnit[0] * offset + upUnit[0] * rise;
        const y = transformed[5] + advanceUnit[1] * offset + upUnit[1] * rise;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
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
      (pdfjs) =>
        pdfjs.getDocument(signedUrl).promise as unknown as PdfDocumentLike,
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
  if (entry.assetFormat !== "pdf" || !entry.signedUrl || entry.blank) return null;
  let promise = pageCache.get(entry.key);
  if (!promise) {
    promise = (async () => {
      const doc = await loadPdfDocument(entry.signedUrl!, pdfCache);
      const page = await doc.getPage((entry.sourcePageIndex??entry.pageIndex) + 1);
      const textContent = await page.getTextContent();
      const viewport = page.getViewport({ scale: PDF_DPI_FACTOR });
      // Keep PDF.js item indices (including marked-content and empty items).
      const items: TextItemLike[] = (textContent.items ?? []).map((raw) => {
        if (typeof (raw as TextItemLike | null)?.str !== "string") return {};
        const normalized = normalizeTextItem(raw);
        if (normalized) return normalized;
        const item = raw as TextItemLike | null;
        return typeof item?.str === "string" ? {str: item.str, hasEOL: item.hasEOL} : {};
      });
      let text = "";
      const ranges: PageTextData["ranges"] = [];
      let textDivIndex = 0;
      let previousItem: TextItemLike | null = null;
      let pendingLineBreak = false;

      items.forEach((item, itemIndex) => {
        if (typeof item.str !== "string") return;
        const str = item.str;
        const currentTextDivIndex = textDivIndex++;
        if (!str) {
          if (item.hasEOL) pendingLineBreak = true;
          return;
        }
        // Source SearchTextPanel: separators never enter glyph ranges.
        if (previousItem && (
          (pendingLineBreak && !/\s$/.test(text) && !/^\s/.test(str)) ||
          needsTextItemSeparator(previousItem, item)
        )) text += " ";
        pendingLineBreak = Boolean(item.hasEOL);
        previousItem = item;
        const start = text.length;
        text += str;
        ranges.push({start, end: start + str.length, itemIndex, textDivIndex: currentTextDivIndex});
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
  const page = await doc.getPage((entry.sourcePageIndex??entry.pageIndex) + 1);
  const base=page.getViewport({scale:1});
  const dpr=Math.min(window.devicePixelRatio||1,3);
  // Survey PagesPanel crisp pass: fit the longer side into its 200px box.
  const scale=Math.min(THUMBNAIL_BOX_MAX/Math.max(base.width,base.height),THUMBNAIL_MAX_PIXEL_SCALE/dpr);
  const viewport = page.getViewport({scale});
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return null;

  canvas.width = viewport.width * dpr;
  canvas.height = viewport.height * dpr;
  context.scale(dpr, dpr);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, viewport.width, viewport.height);

  if(!entry.blank)await page.render({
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
