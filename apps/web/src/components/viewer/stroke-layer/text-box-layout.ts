import { textFont, type TextFormat } from "@/lib/text-format";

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
