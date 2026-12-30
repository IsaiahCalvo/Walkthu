import { turnToward, type TextTurn } from "@/lib/text-markup";
import { pdfjsFontOptions, pdfWorkerUrl } from "@/lib/pdfjs-assets";
import { askAgainForPdfReader } from "@/lib/pdf-reader";
import { pdfPasswordFor } from "@/lib/pdf-passwords";
import { loadCachedPdfBytesWithin } from "@/lib/device-cache/pdf-byte-cache";
import type { SearchRectangle, SheetEntry } from "./floor-rail-model";

type PdfjsModule = (typeof import("react-pdf"))["pdfjs"];
let pdfjsPromise: Promise<PdfjsModule> | null = null;
let pdfjsResolved: PdfjsModule | null = null;

export type PdfDocumentLike = {
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
  destroy?: () => Promise<void>;
};

export type PdfPageLike = {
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
    operationsFilter?: (index: number) => boolean;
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
  ranges: Array<{ start: number; end: number; itemIndex: number }>;
  viewportTransform: number[];
  /** Page size at the same scale (CSS px at 100%), turned with the page. */
  viewportSize?: { width: number; height: number };
  styles?: PageTextStyles;
};

const PDF_DPI_FACTOR = 96 / 72;
export const THUMBNAIL_JPEG_QUALITY = 0.72;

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

// pdf.js's text layer sets the words in the browser's own font: the box a
// selection (and Survey's search highlight) gets runs from `rise` above the
// baseline to `drop` below it, in ems of the text's size.
const fontBoxes = new Map<string, { rise: number; drop: number } | null>();
function fontBoxOf(family: string) {
  const known = fontBoxes.get(family);
  if (known !== undefined) return known;
  let box: { rise: number; drop: number } | null = null;
  const context = getSearchTextMeasureContext();
  if (context) {
    context.font = `100px ${family}`;
    const metrics = context.measureText("x");
    const ascent = metrics.fontBoundingBoxAscent / 100;
    const descent = metrics.fontBoundingBoxDescent / 100;
    const height = ascent + descent;
    if (height > 0.5 && height < 3) {
      const rise = ascent / height + (height - 1) / 2;
      box = { rise, drop: height - rise };
    }
  }
  fontBoxes.set(family, box);
  return box;
}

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

function getPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("react-pdf").then((mod) => {
      mod.pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      askAgainForPdfReader(mod.pdfjs);
      pdfjsResolved = mod.pdfjs;
      return mod.pdfjs;
    });
    // Not loaded now (no internet) is no reason never to ask again.
    pdfjsPromise.catch(() => {
      pdfjsPromise = null;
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
  return entry.hasEOL === true
    ? { str, width, height, transform, fontName, hasEOL: true }
    : { str, width, height, transform, fontName };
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

/** pdf.js's Util.transform, without waiting for pdf.js to load. */
export function multiplyPdfMatrices(m1: number[], m2: number[]): number[] {
  if (m1.length < 6 || m2.length < 6) return [];
  return [
    m1[0]! * m2[0]! + m1[2]! * m2[1]!,
    m1[1]! * m2[0]! + m1[3]! * m2[1]!,
    m1[0]! * m2[2]! + m1[2]! * m2[3]!,
    m1[1]! * m2[2]! + m1[3]! * m2[3]!,
    m1[0]! * m2[4]! + m1[2]! * m2[5]! + m1[4]!,
    m1[1]! * m2[4]! + m1[3]! * m2[5]! + m1[5]!,
  ];
}

function transformPdfMatrices(m1: number[], m2: number[]): number[] {
  if (!pdfjsResolved) return [];
  const pdfUtil = pdfjsResolved as unknown as {
    Util: { transform: (left: number[], right: number[]) => number[] };
  };
  return pdfUtil.Util.transform(m1, m2);
}

/** The tallest run of text a match touches, in PDF points (Survey's resolveMatchLineHeight). */
export function matchLineHeight(page: PageTextData, matchStart: number, matchLength: number): number | null {
  let height = 0;
  for (const range of page.ranges) {
    if (range.end <= matchStart) continue;
    if (range.start >= matchStart + matchLength) break;
    const item = page.items[range.itemIndex];
    height = Math.max(height, Math.abs(item?.height ?? 0) || Math.hypot(item?.transform?.[2] ?? 0, item?.transform?.[3] ?? 0));
  }
  return height > 0 ? height : null;
}

export function buildRectanglesForMatch(
  pageData: PageTextData,
  matchStart: number,
  matchLength: number,
  transformMatrices = transformPdfMatrices,
  measureTextWidth: TextMeasurer = measureTextWidthWithCanvas,
): (SearchRectangle & { turn?: TextTurn })[] {
  const matchEnd = matchStart + matchLength;
  const rects: (SearchRectangle & { turn?: TextTurn })[] = [];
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
    // Measured, the box is the text layer's own; the pads are for a guess.
    const fontBox = segmentAdvance.method === "canvas-ratio" ? fontBoxOf(fontFamily?.trim() || SEARCH_TEXT_FALLBACK_FONT_FAMILY) : null;
    const startOffset = segmentAdvance.start - (fontBox ? 0 : leftPad);
    const endOffset =
      segmentAdvance.start + Math.max(segmentAdvance.width, 2) + (fontBox ? 0 : rightPad);
    const ascent = fontBox ? fontHeight * fontBox.rise : fontHeight * TEXT_HIGHLIGHT_ASCENT_RATIO + topPad;
    const descent = fontBox ? fontHeight * fontBox.drop : fontHeight * (1 - TEXT_HIGHLIGHT_ASCENT_RATIO) + bottomPad;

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

    const turn = turnToward(...advanceUnit);
    rects.push({
      x: minX,
      y: minY,
      width: Math.max(maxX - minX, 2),
      height: Math.max(maxY - minY, TEXT_HIGHLIGHT_MIN_HEIGHT * viewportScale),
      ...(turn ? { turn } : {}),
    });
  }

  return rects;
}

// The rail opens its own pdf.js document; a copy already on this device
// spares it a second download of the same file.
const RAIL_DEVICE_LOOKUP_TIMEOUT_MS = 400;

async function loadPdfDocument(
  entry: SheetEntry,
  cache: Map<string, Promise<PdfDocumentLike>>,
) {
  const signedUrl = entry.signedUrl!;
  const cacheKey =
    entry.assetId && entry.assetStoragePath
      ? `${entry.assetId}\u0000${entry.assetStoragePath}`
      : signedUrl;
  let promise = cache.get(cacheKey);
  if (!promise) {
    promise = (async () => {
      const [pdfjs, cached] = await Promise.all([
        getPdfjs(),
        entry.assetId && entry.assetStoragePath
          ? loadCachedPdfBytesWithin(
              {
                assetId: entry.assetId,
                storagePath: entry.assetStoragePath,
              },
              RAIL_DEVICE_LOOKUP_TIMEOUT_MS,
            )
          : Promise.resolve(null),
      ]);
      const options = { ...pdfjsFontOptions, password: pdfPasswordFor(entry.assetId) };
      const task = cached
        ? pdfjs.getDocument({ ...options, data: cached })
        : pdfjs.getDocument({ ...options, url: signedUrl });
      return task.promise as unknown as PdfDocumentLike;
    })();
    cache.set(cacheKey, promise);
    // A failed open must not poison later attempts with the same link.
    promise.catch(() => {
      if (cache.get(cacheKey) === promise) cache.delete(cacheKey);
    });
  }
  return promise;
}

function shouldInsertSpaceBetween(
  previous: TextItemLike,
  current: TextItemLike,
): boolean {
  if (previous.hasEOL) return true;
  const pt = previous.transform;
  const ct = current.transform;
  if (!pt || pt.length < 6 || !ct || ct.length < 6) return false;

  const pa = clampFinite(pt[0]);
  const pb = clampFinite(pt[1]);
  const pc = clampFinite(pt[2]);
  const pd = clampFinite(pt[3]);
  const ptx = clampFinite(pt[4]);
  const pty = clampFinite(pt[5]);

  const ca = clampFinite(ct[0]);
  const cb = clampFinite(ct[1]);
  const cc = clampFinite(ct[2]);
  const cd = clampFinite(ct[3]);
  const ctx = clampFinite(ct[4]);
  const cty = clampFinite(ct[5]);

  const prevAdvLen = Math.hypot(pa, pb);
  const prevUpLen = Math.hypot(pc, pd);
  const currAdvLen = Math.hypot(ca, cb);
  const currUpLen = Math.hypot(cc, cd);

  const advUnit: [number, number] =
    prevAdvLen > 0 ? [pa / prevAdvLen, pb / prevAdvLen] : [1, 0];
  const upUnit: [number, number] =
    prevUpLen > 0 ? [pc / prevUpLen, pd / prevUpLen] : [-advUnit[1], advUnit[0]];
  const currAdvUnit: [number, number] =
    currAdvLen > 0 ? [ca / currAdvLen, cb / currAdvLen] : [1, 0];

  // Different text orientation (e.g. horizontal label followed by rotated label).
  if (advUnit[0] * currAdvUnit[0] + advUnit[1] * currAdvUnit[1] < 0.9) {
    return true;
  }

  const prevFontSize =
    prevUpLen || Math.abs(clampFinite(previous.height ?? 0)) || prevAdvLen || 10;
  const currFontSize =
    currUpLen ||
    Math.abs(clampFinite(current.height ?? 0)) ||
    currAdvLen ||
    prevFontSize;
  const fontSize = Math.max(Math.min(prevFontSize, currFontSize), 1);

  const dx = ctx - ptx;
  const dy = cty - pty;
  const along = dx * advUnit[0] + dy * advUnit[1];
  const perp = Math.abs(dx * upUnit[0] + dy * upUnit[1]);

  // Different baseline / line, or jumped backward along the same baseline.
  if (perp > fontSize * 0.45 || along < -fontSize * 0.25) {
    return true;
  }

  const prevWidth = clampFinite(previous.width ?? 0);
  if (prevWidth > 0) {
    // Mid-word kerning splits have ~0 gap; word spaces and separate labels have
    // a visible horizontal gap (~0.2+ em).
    return along - prevWidth >= fontSize * 0.18;
  }

  const prevLength = previous.str?.length ?? 0;
  return prevLength > 0 && along > prevLength * prevFontSize * 0.9;
}

/** A page's text in content order, with where each item sits (CSS px at 100%). */
export async function buildPageTextData(
  page: Pick<PdfPageLike, "getTextContent" | "getViewport">,
): Promise<PageTextData> {
  const textContent = await page.getTextContent();
  const viewport = page.getViewport({ scale: PDF_DPI_FACTOR });
  const items = (textContent.items ?? [])
    .map(normalizeTextItem)
    .filter((item): item is TextItemLike => item !== null);
  let text = "";
  const ranges: PageTextData["ranges"] = [];
  let previousNonEmpty: TextItemLike | null = null;
  let pendingSeparator = false;

  items.forEach((item, itemIndex) => {
    const str = item.str ?? "";
    if (str.length === 0) {
      if (item.hasEOL) pendingSeparator = true;
      ranges.push({ start: text.length, end: text.length, itemIndex });
      return;
    }
    if (
      previousNonEmpty !== null &&
      text.length > 0 &&
      !/\s$/.test(text) &&
      !/^\s/.test(str) &&
      (pendingSeparator || shouldInsertSpaceBetween(previousNonEmpty, item))
    ) {
      text += " ";
    }
    const start = text.length;
    text += str;
    ranges.push({ start, end: start + str.length, itemIndex });
    previousNonEmpty = item;
    pendingSeparator = item.hasEOL === true;
  });

  return {
    text,
    items,
    ranges,
    viewportTransform: viewport.transform,
    viewportSize: { width: viewport.width, height: viewport.height },
    styles: normalizeTextStyles(textContent.styles),
  };
}

type TextItemBox = {
  start: number;
  end: number;
  origin: [number, number];
  advance: [number, number];
  up: [number, number];
  width: number;
  ascent: number;
  descent: number;
};

const itemBoxCache = new WeakMap<PageTextData, TextItemBox[]>();

function textItemBoxes(pageData: PageTextData): TextItemBox[] {
  const cached = itemBoxCache.get(pageData);
  if (cached) return cached;
  const viewportScale =
    Math.hypot(
      clampFinite(pageData.viewportTransform[0] ?? 0),
      clampFinite(pageData.viewportTransform[1] ?? 0),
    ) || 1;
  const boxes: TextItemBox[] = [];
  for (const range of pageData.ranges) {
    const item = pageData.items[range.itemIndex];
    if (!item?.str || !item.transform || !item.str.trim()) continue;
    const m = multiplyPdfMatrices(pageData.viewportTransform, item.transform);
    if (m.length < 6) continue;
    const advanceLength = Math.hypot(clampFinite(m[0]), clampFinite(m[1]));
    const upLength = Math.hypot(clampFinite(m[2]), clampFinite(m[3]));
    const fontHeight = upLength || clampFinite(item.height ?? 0, 12) * viewportScale || 12;
    boxes.push({
      start: range.start,
      end: range.end,
      origin: [m[4], m[5]],
      advance: advanceLength > 0 ? [m[0] / advanceLength, m[1] / advanceLength] : [1, 0],
      up: upLength > 0 ? [m[2] / upLength, m[3] / upLength] : [0, -1],
      width: clampFinite(item.width ?? 0) * viewportScale || item.str.length * fontHeight * 0.5,
      ascent: fontHeight * 0.85,
      descent: fontHeight * 0.25,
    });
  }
  itemBoxCache.set(pageData, boxes);
  return boxes;
}

/**
 * The text offset nearest a point (CSS px at 100%, like the search boxes):
 * the closest item by distance to its box, then the glyph boundary along its
 * baseline, assuming even glyph widths. Null when no text is within `reach`.
 */
export function textOffsetAtPoint(
  pageData: PageTextData,
  x: number,
  y: number,
  reach = Infinity,
): number | null {
  let best: { distance: number; offset: number } | null = null;
  for (const box of textItemBoxes(pageData)) {
    const dx = x - box.origin[0];
    const dy = y - box.origin[1];
    const along = dx * box.advance[0] + dy * box.advance[1];
    const rise = dx * box.up[0] + dy * box.up[1];
    const outsideAlong = along < 0 ? -along : along > box.width ? along - box.width : 0;
    const outsideRise = rise > box.ascent ? rise - box.ascent : rise < -box.descent ? -box.descent - rise : 0;
    // Lines matter more than columns: being on the wrong line costs more.
    const distance = Math.hypot(outsideAlong, outsideRise * 3);
    if (distance > reach) continue;
    if (best && distance >= best.distance) continue;
    const length = box.end - box.start;
    const fraction = box.width > 0 ? Math.min(1, Math.max(0, along / box.width)) : 0;
    best = { distance, offset: box.start + Math.round(fraction * length) };
  }
  return best?.offset ?? null;
}

export async function loadPageTextData(
  entry: SheetEntry,
  pdfCache: Map<string, Promise<PdfDocumentLike>>,
  pageCache: Map<string, Promise<PageTextData | null>>,
) {
  // An added blank page has no words of the file's, only its source's size.
  if (entry.assetFormat !== "pdf" || !entry.signedUrl || entry.blank) return null;
  let promise = pageCache.get(entry.key);
  if (!promise) {
    promise = (async () => {
      const doc = await loadPdfDocument(entry, pdfCache);
      const page = await doc.getPage((entry.sourcePageIndex ?? entry.pageIndex) + 1);
      return buildPageTextData(page);
    })();
    pageCache.set(entry.key, promise);
    // The next search reads the page again.
    promise.catch(() => pageCache.delete(entry.key));
  }
  return promise;
}

/** The rail's own copy of an entry's file, or null when the entry isn't a PDF's. */
export async function loadRailPdf(entry: SheetEntry, pdfCache: Map<string, Promise<PdfDocumentLike>>) {
  return entry.assetFormat === "pdf" && entry.signedUrl ? loadPdfDocument(entry, pdfCache) : null;
}

/** The rail's own copy of a file's page, or null when the entry isn't a PDF's. */
export async function loadRailPdfPage(entry: SheetEntry, pdfCache: Map<string, Promise<PdfDocumentLike>>) {
  const doc = await loadRailPdf(entry, pdfCache);
  return doc && doc.getPage(entry.pageIndex + 1);
}

/** The longest side a page is shown at in the Pages panel, in CSS px (Survey's sidebar/pageThumbnailBox.js). */
export const THUMBNAIL_LONGEST_SIDE = 200;
export const THUMBNAIL_MAX_DPR = 3;

export const thumbnailDpr = () => Math.min(window.devicePixelRatio || 1, THUMBNAIL_MAX_DPR);

/** Page points to thumbnail px. */
export const thumbnailScale = (widthPt: number, heightPt: number) =>
  THUMBNAIL_LONGEST_SIDE / Math.max(1, widthPt, heightPt);

/**
 * Draws a page at the very size its thumbnail is shown: pdf.js keeps a thin
 * plan line one pixel wide, and a bigger picture shrunk by the browser fades
 * it to pale grey (B11).
 */
export async function renderPdfThumbnail(
  entry: SheetEntry,
  pdfCache: Map<string, Promise<PdfDocumentLike>>,
  /** Says which drawing steps to run, to leave some of the page out. */
  stepsFor?: (page: PdfPageLike) => Promise<((index: number) => boolean) | undefined>,
) {
  const page = await loadRailPdfPage(entry, pdfCache);
  if (!page) return null;
  const operationsFilter = await stepsFor?.(page);
  const paper = page.getViewport({ scale: 1 });
  const dpr = thumbnailDpr();
  const viewport = page.getViewport({ scale: thumbnailScale(paper.width, paper.height) * dpr });
  const canvas = document.createElement("canvas");
  try {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;

    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    context.fillStyle = "#fff";
    context.fillRect(0, 0, viewport.width, viewport.height);

    await page.render({
      canvasContext: context,
      viewport,
      background: "rgb(255, 255, 255)",
      ...(operationsFilter ? { operationsFilter } : {}),
    }).promise;

    return {
      src: canvas.toDataURL("image/jpeg", THUMBNAIL_JPEG_QUALITY),
      width: viewport.width / dpr,
      height: viewport.height / dpr,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    (page as { cleanup?: () => void }).cleanup?.();
  }
}
