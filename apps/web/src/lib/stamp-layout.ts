/**
 * How a stamp's words and border fill its box, shared by the viewer and the
 * PDF export so both draw the same stamp at any box size. Units are whatever
 * the box is measured in (screen pixels or PDF points).
 *
 * A stamp is a 120 x 60 pt box: a 2 pt border and 11 pt words in the middle,
 * on lines 18 pt apart, as Survey's (drawboardStamps.js). Stamps saved before
 * Dec 2026 were one bold line that filled a smaller box; their stored font
 * size tells them apart, and they keep that look.
 *
 * Since KAL-1000 a stamp carries a text format, as Survey's do, and is drawn,
 * styled, typed in and exported as a text box with roomier lines. stampLayout
 * draws the ones saved without a format; the first change gives them one.
 */
import type { TextFormat } from "./text-format";

// Advance widths per 1000 em for what a stamp holds.
const REGULAR_WIDTHS: Record<string, number> = {
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278,
  J: 500, K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722,
  S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  " ": 278, "-": 333, ".": 278, "/": 278, "&": 667,
};
const BOLD_WIDTHS: Record<string, number> = {
  A: 722, B: 722, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278,
  J: 556, K: 722, L: 611, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722,
  S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  " ": 278, "-": 333, ".": 278, "/": 278, "&": 722,
};
const BOLD_TRACKING_EM = 0.04;

export const STAMP_BOX_PT = { width: 120, height: 60 } as const;
const STAMP_FONT_PT = 11;
const STAMP_LINE_PT = 18;
const STAMP_BORDER_PT = 2;
const STAMP_PAD_PT = 6;
/** The border a stamp is saved with, in page px (2 pt). */
export const STAMP_BORDER_PX = (STAMP_BORDER_PT * 4) / 3;
/** The font size a stamp is saved with, in page px (11 pt). */
export const STAMP_FONT_PX = (STAMP_FONT_PT * 4) / 3;

/** From one line of a stamp to the next, times its font size (18 on 11 pt). */
export const STAMP_LINE_HEIGHT = STAMP_LINE_PT / STAMP_FONT_PT;

/** Two-line presets that break somewhere a full first line would not. */
const FIXED_LINES: Record<string, readonly string[]> = {
  "REVISE AND RESUBMIT": ["REVISE", "AND RESUBMIT"],
};

function textUnits(text: string, widths: Record<string, number>, other: number) {
  let units = 0;
  for (const char of text) units += widths[char] ?? other;
  return units / 1000;
}

/** Width of one stamp line at `size`. */
export function stampTextWidth(text: string, size: number, bold = false): number {
  if (!bold) return textUnits(text, REGULAR_WIDTHS, 556) * size;
  const count = [...text].length;
  return (textUnits(text, BOLD_WIDTHS, 667) + Math.max(0, count - 1) * BOLD_TRACKING_EM) * size;
}

export type StampLayout = {
  lines: readonly string[];
  fontSize: number;
  /** From one line's middle to the next. */
  lineStep: number;
  border: number;
  /** From the box's edge in to the middle of the border line. 0 = on the edge. */
  inset: number;
  bold: boolean;
  letterSpacing: number;
};

function wrapWords(text: string, size: number, room: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1);
    if (last !== undefined && stampTextWidth(`${last} ${word}`, size) <= room) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** `borderPx` is the border the stamp is saved with; it grows with the box. */
export function stampLayout(
  value: string,
  width: number,
  height: number,
  savedFontPx: number,
  borderPx = STAMP_BORDER_PX,
): StampLayout {
  const text = value.trim();
  if (Math.abs(savedFontPx - STAMP_FONT_PX) > 0.05) {
    const border = Math.max(0.5, height * 0.05);
    const byHeight = height * 0.38;
    const room = Math.max(0, width - 2 * border - height * 0.4);
    const atOne = stampTextWidth(text, 1, true);
    const byWidth = atOne > 0 ? room / atOne : byHeight;
    const fontSize = Math.max(1, Math.min(byHeight, byWidth));
    return { lines: [text], fontSize, lineStep: fontSize, border, inset: border / 2, bold: true, letterSpacing: fontSize * BOLD_TRACKING_EM };
  }
  const scale = Math.max(0.01, Math.min(width / STAMP_BOX_PT.width, height / STAMP_BOX_PT.height));
  const room = Math.max(1, width - 2 * STAMP_PAD_PT * scale);
  const tall = Math.max(1, height - 2 * STAMP_PAD_PT * scale);
  let fontSize = STAMP_FONT_PT * scale;
  let lines: readonly string[] = [text];
  // Own words can be long: shrink until every line fits the box.
  for (let step = 0; step < 24; step += 1) {
    lines = FIXED_LINES[text] ?? wrapWords(text, fontSize, room);
    const fits =
      lines.every((line) => stampTextWidth(line, fontSize) <= room + 0.01) &&
      ((lines.length - 1) * STAMP_LINE_PT + STAMP_FONT_PT) * (fontSize / STAMP_FONT_PT) <= tall;
    if (fits) break;
    fontSize *= 0.92;
  }
  return {
    lines,
    fontSize,
    lineStep: fontSize * (STAMP_LINE_PT / STAMP_FONT_PT),
    border: STAMP_BORDER_PT * scale * (borderPx / STAMP_BORDER_PX),
    inset: 0,
    bold: false,
    letterSpacing: 0,
  };
}

type StampStroke = {
  color: string;
  opacity: number;
  widthPx: number;
  text?: { kind: string; value: string; fontSizePx: number; format?: TextFormat };
};

/**
 * A stamp as the text box it is drawn as: its words broken into lines, its
 * size and its border written out. `box` is its size on the page in page px;
 * without one it is read at the size a stamp is placed.
 */
export function withStampFormat<T extends StampStroke>(stroke: T, box?: { width: number; height: number }): T {
  const text = stroke.text;
  if (text?.kind !== "stamp" || text.format) return stroke;
  const { width, height } = box ?? { width: (STAMP_BOX_PT.width * 4) / 3, height: (STAMP_BOX_PT.height * 4) / 3 };
  const layout = stampLayout(text.value, width, height, text.fontSizePx, stroke.widthPx);
  const format: TextFormat = {
    ...(layout.bold ? { bold: true } : {}),
    borderColor: stroke.color,
    ...(stroke.opacity < 1 ? { borderOpacity: stroke.opacity } : {}),
    borderWidth: Math.max(1, layout.border),
    textAlign: "center",
    verticalAlign: "middle",
  };
  return { ...stroke, text: { ...text, value: layout.lines.join("\n"), fontSizePx: layout.fontSize, format } };
}
