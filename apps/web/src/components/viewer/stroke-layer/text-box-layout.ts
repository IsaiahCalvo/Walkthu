import { textFont, type TextFormat } from "@/lib/text-format";
import { calloutTip, withCalloutLeader } from "./callout-leader";
import type { CanonicalAnnotationStroke } from "./geometry-eraser";
import type { StrokePoint } from "./stroke-path";

export const TEXT_BOX_LINE_HEIGHT = 1.25;
export const TEXT_BOX_MIN_WIDTH_PX = 120;
export const TEXT_BOX_DEFAULT_WIDTH_PCT = 0.22;
export const TEXT_BOX_MAX_WIDTH_PCT = 0.42;
export const TEXT_BOX_MIN_HEIGHT_PCT = 0.07;
export const TEXT_BOX_MAX_HEIGHT_PCT = 0.95;

export function textBoxPaddingPx(kind: "text" | "callout"): number {
  return kind === "callout" ? 6 : 2;
}

export function defaultTextBoxWidthPct(pageWidth: number): number {
  if (!(pageWidth > 0)) return TEXT_BOX_DEFAULT_WIDTH_PCT;
  return Math.min(
    TEXT_BOX_MAX_WIDTH_PCT,
    Math.max(TEXT_BOX_MIN_WIDTH_PX / pageWidth, TEXT_BOX_DEFAULT_WIDTH_PCT),
  );
}

// Standard Helvetica advance widths (per 1000 em) for printable ASCII.
// Keeps wrapped line estimates faithful to both PDF Helvetica and browser sans-serif
// even in headless/JSDOM environments where Canvas 2D is unavailable.
const HELVETICA_CHAR_WIDTHS: Record<string, number> = {
  " ": 278, "!": 278, '"': 355, "#": 556, "$": 556, "%": 889, "&": 667, "'": 191,
  "(": 333, ")": 333, "*": 389, "+": 584, ",": 278, "-": 333, ".": 278, "/": 278,
  "0": 556, "1": 556, "2": 556, "3": 556, "4": 556, "5": 556, "6": 556, "7": 556,
  "8": 556, "9": 556, ":": 278, ";": 278, "<": 584, "=": 584, ">": 584, "?": 556,
  "@": 1015,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500,
  K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611,
  U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  "[": 278, "\\": 278, "]": 278, "^": 469, _: 556, "`": 333,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222,
  k: 500, l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278,
  u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
  "{": 334, "|": 260, "}": 334, "~": 584,
};

let measureCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (measureCtx !== undefined) return measureCtx;
  if (typeof document === "undefined") {
    measureCtx = null;
    return null;
  }
  try {
    const canvas = document.createElement("canvas");
    measureCtx = canvas.getContext("2d");
  } catch {
    measureCtx = null;
  }
  return measureCtx;
}

export function estimateTextWidthPx(
  text: string,
  fontSizePx: number,
  format?: TextFormat,
): number {
  const font = textFont(format);
  if (font.pdf === "Cour") {
    return Array.from(text).length * fontSizePx * 0.6;
  }
  let units = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    // Wide CJK / emoji glyphs roughly occupy 1 em.
    if (code > 0x2e7f) {
      units += 1000;
    } else {
      units += HELVETICA_CHAR_WIDTHS[ch] ?? 556;
    }
  }
  let scale = 1;
  if (format?.bold) scale *= 1.08;
  if (font.value === "Verdana") scale *= 1.12;
  else if (font.value === "Georgia") scale *= 1.06;
  return (units * fontSizePx * scale) / 1000;
}

function measureBrowserTextWidthPx(
  text: string,
  fontSizePx: number,
  format?: TextFormat,
): number | null {
  const ctx = getMeasureContext();
  if (!ctx) return null;
  const fontCss = [
    format?.italic ? "italic" : "",
    format?.bold ? "bold" : "",
    `${fontSizePx}px`,
    textFont(format).css,
  ]
    .filter(Boolean)
    .join(" ");
  ctx.font = fontCss;
  const width = ctx.measureText(text).width;
  return Number.isFinite(width) && width >= 0 ? width : null;
}

function countWrappedLinesWithMeasurer(
  text: string,
  innerWidthPx: number,
  measure: (segment: string) => number,
): number {
  const available = Math.max(1, innerWidthPx);
  const paragraphs = text.split(/\r?\n/);
  let totalLines = 0;

  for (const paragraph of paragraphs) {
    if (paragraph.length === 0) {
      totalLines += 1;
      continue;
    }
    const tokens = paragraph.match(/\S+\s*|\s+/gu) ?? [paragraph];
    let currentLine = "";
    let paragraphLines = 0;

    for (const token of tokens) {
      const candidate = currentLine + token;
      // Trailing spaces on a line hang/collapse at wrap points in CSS pre-wrap.
      if (currentLine.length > 0 && measure(candidate.trimEnd()) > available) {
        paragraphLines += 1;
        currentLine = "";
      }

      if (currentLine.length === 0 && measure(token.trimEnd()) > available) {
        // Single overlong token: break character-by-character (overflow-wrap: break-word).
        for (const ch of token) {
          if (currentLine.length > 0 && measure(currentLine + ch) > available) {
            paragraphLines += 1;
            currentLine = ch;
          } else {
            currentLine += ch;
          }
        }
      } else {
        currentLine += token;
      }
    }

    if (currentLine.length > 0 || paragraphLines === 0) {
      paragraphLines += 1;
    }
    totalLines += paragraphLines;
  }

  return Math.max(1, totalLines);
}

/**
 * Counts wrapped lines using BOTH PDF standard-font metrics and (when in a
 * browser) live Canvas 2D metrics, returning the maximum so neither the viewer
 * nor the exported PDF clips a wrapped last line.
 */
export function countWrappedLines(
  value: string,
  innerWidthPx: number,
  fontSizePx: number,
  format?: TextFormat,
): number {
  const trimmed = value.replace(/\r\n/g, "\n");
  if (!trimmed) return 1;

  const estimatedLines = countWrappedLinesWithMeasurer(trimmed, innerWidthPx, (segment) =>
    estimateTextWidthPx(segment, fontSizePx, format),
  );

  const probe = measureBrowserTextWidthPx("M", fontSizePx, format);
  if (probe === null || probe <= 0) {
    return estimatedLines;
  }

  const browserLines = countWrappedLinesWithMeasurer(
    trimmed,
    innerWidthPx,
    (segment) => measureBrowserTextWidthPx(segment, fontSizePx, format) ?? estimateTextWidthPx(segment, fontSizePx, format),
  );

  return Math.max(estimatedLines, browserLines);
}

/**
 * Computes the height (in page CSS px) needed to render all wrapped lines of a
 * text box or callout without clipping in either the SVG foreignObject or the
 * exported PDF FreeText annotation.
 */
export function measureTextBoxHeightPx(options: {
  value: string;
  boxWidthPx: number;
  fontSizePx: number;
  kind: "text" | "callout";
  format?: TextFormat;
}): number {
  const { value, boxWidthPx, fontSizePx, kind, format } = options;
  const pad = textBoxPaddingPx(kind);
  // Reserve 2px horizontally for subpixel rounding / kerning variance between textarea and SVG div.
  const innerWidthPx = Math.max(1, boxWidthPx - pad * 2 - 2);
  const lines = countWrappedLines(value, innerWidthPx, fontSizePx, format);
  const bottomSafetyPx = Math.max(6, Math.ceil(fontSizePx * 0.35));
  return Math.ceil(lines * fontSizePx * TEXT_BOX_LINE_HEIGHT + pad * 2 + bottomSafetyPx);
}

/**
 * Computes normalized page-fraction width and height for a text box or callout,
 * preserving the minimum default height for short labels while growing to fit
 * all soft-wrapped and hard-broken lines without clipping.
 */
export function textBoxSizeForContent(options: {
  pageWidth: number;
  pageHeight: number;
  fontSizePx: number;
  value: string;
  kind: "text" | "callout";
  format?: TextFormat;
  widthPct?: number;
}): { widthPct: number; heightPct: number } {
  const { pageWidth, pageHeight, fontSizePx, value, kind, format } = options;
  const widthPct = options.widthPct ?? defaultTextBoxWidthPct(pageWidth);
  const boxWidthPx = widthPct * pageWidth;
  const contentHeightPx = measureTextBoxHeightPx({
    value,
    boxWidthPx,
    fontSizePx,
    kind,
    format,
  });
  const minHeightPx = Math.max(fontSizePx * 1.5 + 18, pageHeight * TEXT_BOX_MIN_HEIGHT_PCT);
  const heightPct =
    pageHeight > 0
      ? Math.min(TEXT_BOX_MAX_HEIGHT_PCT, Math.max(contentHeightPx, minHeightPx) / pageHeight)
      : TEXT_BOX_MIN_HEIGHT_PCT;
  return { widthPct, heightPct };
}

export type TextRingFrame = {
  x: number;
  y: number;
  w: number;
  h: number;
};

/**
 * Computes the top-left origin and local (possibly rotated) width and height in
 * page CSS px for a 5-point text or callout box ring `[tl, tr, br, bl, tl]`.
 */
export function textBoxRingFrame(
  ring: readonly StrokePoint[],
  pageWidth: number,
  pageHeight: number,
): TextRingFrame | null {
  const tl = ring[0];
  const tr = ring[1];
  const bl = ring[3];
  if (!tl || !tr || !bl || !(pageWidth > 0) || !(pageHeight > 0)) return null;
  return {
    x: tl.xPct * pageWidth,
    y: tl.yPct * pageHeight,
    w: Math.max(1, Math.hypot((tr.xPct - tl.xPct) * pageWidth, (tr.yPct - tl.yPct) * pageHeight)),
    h: Math.max(1, Math.hypot((bl.xPct - tl.xPct) * pageWidth, (bl.yPct - tl.yPct) * pageHeight)),
  };
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Grows a 5-point text/callout box ring downward along its local vertical axis
 * (preserving width and rotation) when its stored height is shorter than needed
 * to fit all wrapped lines. Never shrinks a manually resized taller box, and
 * returns the original `ring` reference when no growth is required.
 */
export function fitTextBoxRingToContent(options: {
  ring: StrokePoint[];
  pageWidth: number;
  pageHeight: number;
  value: string;
  fontSizePx: number;
  kind: "text" | "callout";
  format?: TextFormat;
  extraMinHeightPx?: number;
}): StrokePoint[] {
  const {
    ring,
    pageWidth,
    pageHeight,
    value,
    fontSizePx,
    kind,
    format,
    extraMinHeightPx = 0,
  } = options;
  if (ring.length !== 5 || !(pageWidth > 0) || !(pageHeight > 0)) {
    return ring;
  }
  const frame = textBoxRingFrame(ring, pageWidth, pageHeight);
  if (!frame || !(frame.h > 0)) return ring;

  const measuredHeightPx = measureTextBoxHeightPx({
    value,
    boxWidthPx: frame.w,
    fontSizePx,
    kind,
    format,
  });
  const targetHeightPx = Math.min(
    pageHeight * TEXT_BOX_MAX_HEIGHT_PCT,
    Math.max(frame.h, measuredHeightPx, extraMinHeightPx),
  );
  const grow = targetHeightPx - frame.h;
  if (!(grow > 0.5)) {
    return ring;
  }

  const up = ring[0]!;
  const down = ring[3]!;
  const dx = ((down.xPct - up.xPct) * grow) / frame.h;
  const dy = ((down.yPct - up.yPct) * grow) / frame.h;
  let nextRing = ring.map((point, index) =>
    index === 2 || index === 3
      ? { xPct: point.xPct + dx, yPct: point.yPct + dy }
      : point,
  );
  if (nextRing.some((p) => p.xPct < 0 || p.xPct > 1 || p.yPct < 0 || p.yPct > 1)) {
    // Shift back inside page bounds when growing near an edge; keep original
    // ring only if the grown box still cannot fit on the page.
    const minX = Math.min(...nextRing.map((p) => p.xPct));
    const maxX = Math.max(...nextRing.map((p) => p.xPct));
    const minY = Math.min(...nextRing.map((p) => p.yPct));
    const maxY = Math.max(...nextRing.map((p) => p.yPct));
    const shiftX = minX < 0 ? -minX : maxX > 1 ? 1 - maxX : 0;
    const shiftY = minY < 0 ? -minY : maxY > 1 ? 1 - maxY : 0;
    const shifted = nextRing.map((p) => ({
      xPct: p.xPct + shiftX,
      yPct: p.yPct + shiftY,
    }));
    const outOfBounds = shifted.some(
      (p) => p.xPct < -1e-9 || p.xPct > 1 + 1e-9 || p.yPct < -1e-9 || p.yPct > 1 + 1e-9,
    );
    if (outOfBounds) {
      return ring;
    }
    nextRing = shifted;
  }
  const rounded = nextRing.map((p) => ({
    xPct: clampUnit(round6(p.xPct)),
    yPct: clampUnit(round6(p.yPct)),
  }));
  // Keep ring identically closed for normalizeAnnotationStroke.
  rounded[4] = rounded[0]!;
  return rounded;
}

/**
 * Returns a text or callout stroke whose box ring (and callout leader) is at
 * least tall enough to fit all wrapped lines without clipping. Stamps,
 * non-text strokes, and already-tall-enough boxes are returned unchanged
 * (preserving object identity).
 */
export function withFittedTextBoxHeight<T extends CanonicalAnnotationStroke>(
  stroke: T,
  pageWidth: number,
  pageHeight: number,
  options?: { extraMinHeightPx?: number; value?: string },
): T {
  const text = stroke.text;
  if (!text || text.kind === "stamp" || !(pageWidth > 0) || !(pageHeight > 0)) {
    return stroke;
  }
  const geometry =
    stroke.geometry?.type === "centerline"
      ? stroke.geometry
      : stroke.points.length === 5
        ? ({ type: "centerline", segments: [stroke.points] } as const)
        : null;
  if (!geometry) return stroke;
  const ring = geometry.segments[0];
  if (!ring || ring.length !== 5) return stroke;

  const value = options?.value ?? text.value;
  const nextRing = fitTextBoxRingToContent({
    ring,
    pageWidth,
    pageHeight,
    value,
    fontSizePx: text.fontSizePx,
    kind: text.kind === "callout" ? "callout" : "text",
    format: text.format,
    extraMinHeightPx: options?.extraMinHeightPx,
  });
  if (nextRing === ring) {
    return stroke;
  }

  let next: T = {
    ...stroke,
    points: nextRing,
    geometry: {
      type: "centerline",
      segments: [nextRing, ...geometry.segments.slice(1)],
    },
  };
  const tip = calloutTip(stroke);
  if (tip) {
    next = withCalloutLeader(next, tip, pageWidth, pageHeight);
  }
  return next;
}
