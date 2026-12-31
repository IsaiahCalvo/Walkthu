import { canEncodeWinAnsi } from "@/lib/pdf-export/unicode-text-appearance";
import { stampLayout, stampTextWidth } from "@/lib/stamp-layout";
import { tabbedWidth } from "@/lib/text-tabs";
import { textBoxPaddingPx, textBoxPaddingYPx, textFont, textLineHeight, type TextFormat } from "@/lib/text-format";
import { hasTextAlignRoom } from "@/vendor/survey-viewer/src/utils/textAlignGrid";
import { calloutKneeAfter, calloutTip, withCalloutLeader } from "./callout-leader";
import type { CanonicalAnnotationStroke } from "./geometry-eraser";
import type { StrokePoint } from "./stroke-path";

/** A callout's box is this much taller than its lines, times the font size, so a g or a y clears its border. */
const CALLOUT_DESCENDER_ROOM = 0.35;
export const TEXT_BOX_MIN_WIDTH_PX = 120;
export const TEXT_BOX_DEFAULT_WIDTH_PCT = 0.22;
export const TEXT_BOX_MAX_WIDTH_PCT = 0.42;
export const TEXT_BOX_MIN_HEIGHT_PCT = 0.07;
export const TEXT_BOX_MAX_HEIGHT_PCT = 0.95;

/** A new text box opens 160 pt wide and a callout 120 by 32 pt, as Survey's. */
const NEW_TEXT_WIDTH_PX = 160 / 0.75;
export const NEW_CALLOUT_WIDTH_PX = 120 / 0.75;
export const NEW_CALLOUT_HEIGHT_PX = 32 / 0.75;

export function defaultTextBoxWidthPct(pageWidth: number): number {
  if (!(pageWidth > 0)) return TEXT_BOX_DEFAULT_WIDTH_PCT;
  return Math.min(
    TEXT_BOX_MAX_WIDTH_PCT,
    Math.max(TEXT_BOX_MIN_WIDTH_PX / pageWidth, TEXT_BOX_DEFAULT_WIDTH_PCT),
  );
}

// Standard Helvetica advance widths (per 1000 em) for printable ASCII and the signs a measurement uses.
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
  "°": 400, "²": 333, "³": 333, "±": 584, "×": 584, "½": 834, "¼": 834, "¾": 834,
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

function wrappedLinesWithMeasurer(
  text: string,
  innerWidthPx: number,
  measureWords: (segment: string) => number,
): string[] {
  const measure = (segment: string) => tabbedWidth(segment, measureWords);
  const available = Math.max(1, innerWidthPx);
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (paragraph.length === 0) {
      lines.push("");
      continue;
    }
    const tokens = paragraph.match(/\S+\s*|\s+/gu) ?? [paragraph];
    let currentLine = "";
    const before = lines.length;

    for (const token of tokens) {
      const candidate = currentLine + token;
      // Trailing spaces on a line hang/collapse at wrap points in CSS pre-wrap.
      if (currentLine.length > 0 && measure(candidate.trimEnd()) > available) {
        lines.push(currentLine);
        currentLine = "";
      }

      if (currentLine.length === 0 && measure(token.trimEnd()) > available) {
        // Single overlong token: break character-by-character (overflow-wrap: break-word).
        for (const ch of token) {
          if (currentLine.length > 0 && measure(currentLine + ch) > available) {
            lines.push(currentLine);
            currentLine = ch;
          } else {
            currentLine += ch;
          }
        }
      } else {
        currentLine += token;
      }
    }

    if (currentLine.length > 0 || lines.length === before) {
      lines.push(currentLine);
    }
  }

  return lines;
}

/** The lines as the browser breaks them. */
function drawnLines(text: string, innerWidthPx: number, fontSizePx: number, format?: TextFormat): string[] {
  return wrappedLinesWithMeasurer(text, innerWidthPx, (segment) =>
    measureBrowserTextWidthPx(segment, fontSizePx, format) ?? estimateTextWidthPx(segment, fontSizePx, format));
}

// Hit only the words the browser lays out, never a box's unused width or
// blank rows. The same line breaks and font metrics fit the rendered box.
export function textWordRects(
  box: TextRingFrame,
  text: NonNullable<CanonicalAnnotationStroke["text"]>,
): TextRingFrame[] {
  const { kind, value, format, fontSizePx } = text;
  if (kind === "stamp" && !format) {
    const { lines, fontSize, lineStep, bold } = stampLayout(value, box.w, box.h, fontSizePx);
    const first = box.y + (box.h - (lines.length - 1) * lineStep - fontSize) / 2;
    return lines.map((line, index) => {
      const w = stampTextWidth(line, fontSize, bold);
      return { x: box.x + (box.w - w) / 2, y: first + index * lineStep, w, h: fontSize };
    });
  }
  const pad = textBoxPaddingPx(kind, format);
  const width = Math.max(1, box.w - pad * 2);
  const measure = (str: string) => tabbedWidth(str, (part) => measureBrowserTextWidthPx(part, fontSizePx, format)
    ?? estimateTextWidthPx(part, fontSizePx, format));
  const lines = drawnLines(value, width, fontSizePx, format);
  const height = fontSizePx * textLineHeight(kind);
  const padY = textBoxPaddingYPx(kind, format);
  const spare = box.h - padY * 2 - height * lines.length;
  const top = box.y + padY + (format?.verticalAlign === "middle" ? spare / 2 : format?.verticalAlign === "bottom" ? spare : 0);
  const words: TextRingFrame[] = [];
  lines.forEach((line, i) => {
    const y = top + height * i + (height - fontSizePx) / 2;
    if (y >= box.y + box.h || y + fontSizePx <= box.y) return;
    const free = width - measure(line.trimEnd());
    const left = box.x + pad + (format?.textAlign === "center" ? free / 2 : format?.textAlign === "right" ? free : 0);
    let before = "";
    for (const token of line.match(/\S+|\s+/gu) ?? []) {
      const x = left + (before ? measure(before) : 0);
      const advance = token.trim() ? measure(token) : 0;
      if (token.trim() && advance > 0) {
        words.push({ x, y, w: Math.min(advance, box.x + box.w - x), h: fontSizePx });
      }
      before += token;
    }
  });
  return words;
}

/**
 * Counts wrapped lines using BOTH PDF standard-font metrics and (when in a
 * browser) live Canvas 2D metrics, returning the maximum so neither the viewer
 * nor the exported PDF clips a wrapped last line. Words the PDF's own font
 * can't spell (Greek, Chinese) are exported as the browser draws them, so only
 * the browser's count holds: a guess at their widths left an empty line.
 */
export function countWrappedLines(
  value: string,
  innerWidthPx: number,
  fontSizePx: number,
  format?: TextFormat,
): number {
  const trimmed = value.replace(/\r\n/g, "\n");
  if (!trimmed) return 1;

  const estimatedLines = () => wrappedLinesWithMeasurer(trimmed, innerWidthPx, (segment) =>
    estimateTextWidthPx(segment, fontSizePx, format),
  ).length;

  const probe = measureBrowserTextWidthPx("M", fontSizePx, format);
  if (probe === null || probe <= 0) {
    return estimatedLines();
  }

  const browserLines = wrappedLinesWithMeasurer(
    trimmed,
    innerWidthPx,
    (segment) => measureBrowserTextWidthPx(segment, fontSizePx, format) ?? estimateTextWidthPx(segment, fontSizePx, format),
  ).length;

  return canEncodeWinAnsi(trimmed) ? Math.max(estimatedLines(), browserLines) : browserLines;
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
  kind: "text" | "callout" | "stamp";
  format?: TextFormat;
}): number {
  const { value, boxWidthPx, fontSizePx, kind, format } = options;
  const pad = textBoxPaddingPx(kind, format);
  // Reserve 2px horizontally for subpixel rounding / kerning variance between textarea and SVG div.
  const innerWidthPx = Math.max(1, boxWidthPx - pad * 2 - 2);
  const lines = countWrappedLines(value, innerWidthPx, fontSizePx, format);
  const room = lines * textLineHeight(kind) + (kind === "callout" ? CALLOUT_DESCENDER_ROOM : 0);
  return room * fontSizePx + textBoxPaddingYPx(kind, format) * 2;
}

/**
 * Is the box taller than its words, so they can sit higher or lower in it?
 * Measured with the room words at the top or the bottom keep, so no spot makes
 * the box grow.
 */
export function boxHasRoomUpDown(
  { kind, value, fontSizePx, format }: { kind: "text" | "callout" | "stamp"; value: string; fontSizePx: number; format?: TextFormat },
  box: { w: number; h: number },
): boolean {
  const pad = textBoxPaddingPx(kind, format);
  const lines = drawnLines(value, Math.max(1, box.w - pad * 2), fontSizePx, format).length;
  const words = (lines * textLineHeight(kind) + (kind === "callout" ? CALLOUT_DESCENDER_ROOM : 0)) * fontSizePx;
  return hasTextAlignRoom({ outerHeight: box.h * 0.75, textHeight: words * 0.75, pad: pad * 0.75 });
}

/** The same, for a saved box. */
export function textCanMoveUpDown(stroke: CanonicalAnnotationStroke, pageWidth: number, pageHeight: number): boolean {
  const ring = stroke.geometry?.type === "centerline" ? stroke.geometry.segments[0] : stroke.points;
  const frame = ring && textBoxRingFrame(ring, pageWidth, pageHeight);
  return !stroke.text || !frame || boxHasRoomUpDown(stroke.text, frame);
}

/** The padding that holds words where they are drawn while they are typed: a textarea has no middle or foot of its own. */
export function typedTextPadding(options: {
  value: string;
  boxWidthPx: number;
  boxHeightPx: number;
  fontSizePx: number;
  kind: "text" | "callout" | "stamp";
  format?: TextFormat;
}): string {
  const { value, boxWidthPx, boxHeightPx, fontSizePx, kind, format } = options;
  const pad = textBoxPaddingPx(kind, format);
  const padY = textBoxPaddingYPx(kind, format);
  const share = format?.verticalAlign === "middle" ? 0.5 : format?.verticalAlign === "bottom" ? 1 : 0;
  const words = share && drawnLines(value, boxWidthPx - pad * 2, fontSizePx, format).length * fontSizePx * textLineHeight(kind);
  const spare = Math.max(0, boxHeightPx - padY * 2 - words) * share;
  return `${padY + spare}px ${pad}px ${padY}px`;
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

type NewTextBox = {
  pageWidth: number;
  pageHeight: number;
  fontSizePx: number;
  value: string;
  kind: "text" | "callout";
  format?: TextFormat;
  /** The width the box was dragged to, if it was. */
  widthPx?: number;
  /** "Fit text boxes to their text" is off: it keeps the width it opened at. */
  keepSize?: boolean;
  /** With keepSize, the height it was dragged to: it is never less tall. */
  heightPx?: number;
};

/** The box a new text box or callout is typed in: a set width, as tall as its words. */
export function newTextBoxSizePx(options: NewTextBox): { width: number; height: number } {
  const { pageWidth, pageHeight, kind } = options;
  const width = Math.min(
    pageWidth * 0.95,
    kind === "callout" ? NEW_CALLOUT_WIDTH_PX : Math.max(24, options.widthPx ?? NEW_TEXT_WIDTH_PX),
  );
  const height = Math.max(
    kind === "callout" ? NEW_CALLOUT_HEIGHT_PX : options.keepSize ? options.heightPx ?? 0 : 0,
    measureTextBoxHeightPx({ ...options, boxWidthPx: width }),
  );
  return { width, height: Math.min(pageHeight * TEXT_BOX_MAX_HEIGHT_PCT, height) };
}

/** The box a text box keeps once typing ends, as Survey's: one line is drawn in around, more keep the width they were typed at. */
export function huggedTextBoxSizePx(options: NewTextBox): { width: number; height: number } {
  const typed = newTextBoxSizePx(options);
  if (options.kind === "callout" || options.keepSize) return typed;
  const { value, fontSizePx, kind, format } = options;
  const pad = textBoxPaddingPx(kind, format);
  const inner = Math.max(1, typed.width - pad * 2 - 2);
  const measures = [(str: string) => estimateTextWidthPx(str, fontSizePx, format)];
  if ((measureBrowserTextWidthPx("M", fontSizePx, format) ?? 0) > 0) {
    measures.push((str) => measureBrowserTextWidthPx(str, fontSizePx, format) ?? 0);
  }
  const text = value.replace(/\r\n/g, "\n");
  const lines = measures.map((measure) => wrappedLinesWithMeasurer(text, inner, measure));
  if (lines.some((wrapped) => wrapped.length > 1)) return typed;
  const widest = Math.max(...measures.map((measure, index) => measure((lines[index]![0] ?? "").trimEnd())));
  const width = Math.min(typed.width, Math.ceil(widest) + pad * 2 + 3);
  return {
    width,
    height: Math.min(options.pageHeight * TEXT_BOX_MAX_HEIGHT_PCT, measureTextBoxHeightPx({ ...options, boxWidthPx: width })),
  };
}

/**
 * A text box still drawn in around its words is drawn in around the new words
 * too. Null for a callout, a turned box, or one somebody has resized.
 */
export function withHuggedTextBox<T extends CanonicalAnnotationStroke>(
  stroke: T,
  value: string,
  pageWidth: number,
  pageHeight: number,
): T | null {
  const text = stroke.text;
  const ring = stroke.geometry?.type === "centerline" ? stroke.geometry.segments[0] : null;
  if (text?.kind !== "text" || !ring || ring.length !== 5 || stroke.rotationDeg) return null;
  const frame = textBoxRingFrame(ring, pageWidth, pageHeight);
  if (!frame) return null;
  const options = { pageWidth, pageHeight, fontSizePx: text.fontSizePx, kind: "text" as const, format: text.format };
  const before = huggedTextBoxSizePx({ ...options, value: text.value, widthPx: Math.max(frame.w, NEW_TEXT_WIDTH_PX) });
  if (Math.abs(before.width - frame.w) > 1.5 || Math.abs(before.height - frame.h) > 1.5) return null;
  const next = huggedTextBoxSizePx({ ...options, value, widthPx: Math.max(frame.w, NEW_TEXT_WIDTH_PX) });
  const points = boxRing(frame.x, frame.y, next.width, next.height, pageWidth, pageHeight);
  return { ...stroke, points, geometry: { type: "centerline", segments: [points] } };
}

/** A box's five-point ring in page fractions, kept on the page. */
export function boxRing(
  x: number, y: number, width: number, height: number, pageWidth: number, pageHeight: number,
): StrokePoint[] {
  const left = Math.max(0, Math.min(x, pageWidth - width)) / pageWidth;
  const top = Math.max(0, Math.min(y, pageHeight - height)) / pageHeight;
  const right = Math.min(1, left + width / pageWidth);
  const bottom = Math.min(1, top + height / pageHeight);
  return [
    { xPct: left, yPct: top },
    { xPct: right, yPct: top },
    { xPct: right, yPct: bottom },
    { xPct: left, yPct: bottom },
    { xPct: left, yPct: top },
  ];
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

/** A stamp's box in page px; undefined for any other mark. */
export function stampBoxPx(
  stroke: { points: StrokePoint[]; geometry?: CanonicalAnnotationStroke["geometry"]; text?: { kind: string } },
  pageWidth: number,
  pageHeight: number,
): { width: number; height: number } | undefined {
  if (stroke.text?.kind !== "stamp") return undefined;
  const ring = stroke.geometry?.type === "centerline" ? stroke.geometry.segments[0] : stroke.points;
  const frame = ring && textBoxRingFrame(ring, pageWidth, pageHeight);
  return frame ? { width: frame.w, height: frame.h } : undefined;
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
  kind: "text" | "callout" | "stamp";
  format?: TextFormat;
  extraMinHeightPx?: number;
  /** Draws a taller box in to its words, too. */
  shrink?: boolean;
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
    shrink = false,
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
    Math.max(shrink ? 0 : frame.h, measuredHeightPx, extraMinHeightPx),
  );
  const grow = targetHeightPx - frame.h;
  if (!(grow > 0.5 || (shrink && grow < -0.5))) {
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

/** Move a grown label only if it covers a previously visible arrow.
 * Use its actual edges so a rotated label keeps its width and angle. */
function clearNewlyCoveredTip(
  original: StrokePoint[], grown: StrokePoint[], tip: StrokePoint, pageWidth: number, pageHeight: number,
) {
  function edges(ring: StrokePoint[]) {
    // Signed distance from the tip along each inward normal, in page pixels.
    const [a, b, , d] = ring;
    const winding = Math.sign((b!.xPct - a!.xPct) * (d!.yPct - a!.yPct) -
      (b!.yPct - a!.yPct) * (d!.xPct - a!.xPct));
    return ring.slice(0, 4).map((start, i) => {
      const end = ring[i + 1]!;
      const dx = (end.xPct - start.xPct) * pageWidth;
      const dy = (end.yPct - start.yPct) * pageHeight;
      const scale = winding / Math.hypot(dx, dy);
      const nx = -dy * scale, ny = dx * scale;
      const distance = (tip.xPct - start.xPct) * pageWidth * nx + (tip.yPct - start.yPct) * pageHeight * ny;
      return { nx, ny, distance };
    });
  }

  const sides = edges(grown);
  const outside = (side: { distance: number }) => side.distance < -1e-7;
  if (sides.some(outside) || !edges(original).some(outside)) return null;

  // Prefer the nearest edge with room for the same landing as on mobile.
  // If even a short leader won't fit, retain the fully sized text box.
  sides.sort((a, b) => a.distance - b.distance);
  for (const gap of [24, 8, 1]) {
    for (const { nx, ny, distance } of sides) {
      const shift = (p: StrokePoint, amount: number) => ({
        xPct: round6(p.xPct + nx * amount / pageWidth),
        yPct: round6(p.yPct + ny * amount / pageHeight),
      });
      const ring = grown.map((p) => shift(p, distance + gap));
      if (!ring.every((p) => p.xPct >= 0 && p.xPct <= 1 && p.yPct >= 0 && p.yPct <= 1)) continue;
      return { ring, leader: [tip, shift(tip, gap / 2), shift(tip, gap)] };
    }
  }
  return null;
}

/**
 * Returns a text or callout stroke whose box ring (and callout leader) is at
 * least tall enough to fit all wrapped lines without clipping. Stamps saved
 * without a format, non-text strokes, and already-tall-enough boxes are returned unchanged
 * (preserving object identity).
 */
export function withFittedTextBoxHeight<T extends CanonicalAnnotationStroke>(
  stroke: T,
  pageWidth: number,
  pageHeight: number,
  options?: { extraMinHeightPx?: number; value?: string; shrink?: boolean },
): T {
  const text = stroke.text;
  if (!text || (text.kind === "stamp" && !text.format) || !(pageWidth > 0) || !(pageHeight > 0)) {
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
    kind: text.kind,
    format: text.format,
    extraMinHeightPx: options?.extraMinHeightPx,
    shrink: options?.shrink,
  });
  if (nextRing === ring) {
    return stroke;
  }

  const tip = calloutTip(stroke);
  const cleared = tip && clearNewlyCoveredTip(ring, nextRing, tip, pageWidth, pageHeight);
  if (cleared) {
    return {
      ...stroke,
      points: cleared.ring,
      geometry: { type: "centerline", segments: [cleared.ring, cleared.leader] },
    };
  }

  const next: T = {
    ...stroke,
    points: nextRing,
    geometry: {
      type: "centerline",
      segments: [nextRing, ...geometry.segments.slice(1)],
    },
  };
  return tip
    ? withCalloutLeader(next, tip, pageWidth, pageHeight, calloutKneeAfter(stroke, nextRing, tip, pageWidth, pageHeight))
    : next;
}

/**
 * `next` is `stroke` in another font or size. A box that was drawn in around
 * its words stays so; one drawn taller only ever grows.
 */
export function withRefittedTextBox<T extends CanonicalAnnotationStroke>(
  stroke: CanonicalAnnotationStroke,
  next: T,
  pageWidth: number,
  pageHeight: number,
): T {
  const text = stroke.text;
  const ring = stroke.geometry?.type === "centerline" ? stroke.geometry.segments[0] : null;
  const frame = ring && textBoxRingFrame(ring, pageWidth, pageHeight);
  if (!text || !frame || text.kind === "stamp") return withFittedTextBoxHeight(next, pageWidth, pageHeight);
  // A new callout opens no less tall than this, however short its words.
  const extraMinHeightPx = text.kind === "callout" ? NEW_CALLOUT_HEIGHT_PX : 0;
  const fitted = Math.max(extraMinHeightPx, measureTextBoxHeightPx({ ...text, boxWidthPx: frame.w }));
  return frame.h - fitted > 1.5
    ? withFittedTextBoxHeight(next, pageWidth, pageHeight)
    : withFittedTextBoxHeight(next, pageWidth, pageHeight, { shrink: true, extraMinHeightPx });
}
