import { TextAlignment, type PDFFont, type PDFHexString } from "pdf-lib";
import { linePieces } from "@/vendor/survey-viewer/src/utils/linePieces";
import { tabbedParts, tabbedWidth } from "../text-tabs";

export type MultilineTextLine = {
  text: string;
  /** What to draw, each part at its own `x`: one, or one between every two tabs. */
  parts: Array<{ encoded: PDFHexString; x: number }>;
  width: number;
  height: number;
  x: number;
  y: number;
};

export type MultilineTextLayout = {
  lineHeight: number;
  lines: MultilineTextLine[];
};

type Bounds = { x: number; y: number; width: number; height: number };

/** Every place a line of `paragraph` may end: before a space, after a hyphen, between Chinese letters. */
function lineEnds(paragraph: string): number[] {
  const ends = new Set<number>([paragraph.length]);
  for (let index = 1; index < paragraph.length; index++) if (/\s/.test(paragraph[index]!)) ends.add(index);
  let at = 0;
  for (const piece of linePieces(paragraph)) if (/\S$/.test(piece)) ends.add(at += piece.length); else at += piece.length;
  return [...ends].sort((a, b) => a - b);
}

/**
 * The longest start of `input` (its paragraph from `from` on) that ends at one
 * of `ends` and is narrower than `maxWidth`, or all of it. pdf-lib's own
 * splitter tries the whole remaining text first and measures and encodes it
 * again for every word it drops, which grows with the cube of the text length:
 * a 4,000-character Text box took about 10 seconds per call, so its PDF timed out (Walkthru #721).
 * This walks the break points forward and measures each candidate once.
 */
function splitOutLine(
  input: string,
  from: number,
  ends: readonly number[],
  maxWidth: number,
  font: PDFFont,
  fontSize: number,
): { line: string; remainder: string | undefined } {
  const measure = (part: string) => font.widthOfTextAtSize(part, fontSize);
  let fitEnd = 0;
  for (const end of ends) {
    const index = end - from;
    if (index <= 0) continue;
    if (index > input.length || tabbedWidth(input.substring(0, index), measure) >= maxWidth) break;
    fitEnd = index;
  }
  if (fitEnd === 0) return { line: input, remainder: undefined };
  return { line: input.substring(0, fitEnd), remainder: input.substring(fitEnd) || undefined };
}

/**
 * Lays out text the way pdf-lib's `layoutMultilineText` does with a fixed font
 * size (same positions and line height; the breaks are the browser's), in time that grows with the
 * text's length instead of its cube. A tab goes to its stop, as on the page.
 */
export function layoutMultilineTextFast(
  text: string,
  options: { font: PDFFont; fontSize: number; alignment: TextAlignment; bounds: Bounds; lineStep?: number },
): MultilineTextLayout {
  const { font, fontSize, alignment, bounds } = options;
  const paragraphs = text
    .replace(/\u0085|\u2028|\u2029/g, "    ")
    .replace(/[\b\v]/g, "")
    .split(/[\n\f\r\v]/);
  const height = font.heightAtSize(fontSize);
  // With a step of its own, each line's capitals sit in the middle of its band.
  const lineHeight = options.lineStep ?? height + height * 0.2;
  const lift = options.lineStep ? options.lineStep / 2 - fontSize * 0.36 : 0;
  const lines: MultilineTextLine[] = [];
  let y = bounds.y + bounds.height;
  for (const paragraph of paragraphs) {
    const ends = lineEnds(paragraph);
    let from = 0;
    let remaining: string | undefined = paragraph;
    while (remaining !== undefined) {
      const { line, remainder } = splitOutLine(remaining, from, ends, bounds.width, font, fontSize);
      const { parts, width } = tabbedParts(line, (part) => font.widthOfTextAtSize(part, fontSize));
      const x =
        alignment === TextAlignment.Center
          ? bounds.x + bounds.width / 2 - width / 2
          : alignment === TextAlignment.Right
            ? bounds.x + bounds.width - width
            : bounds.x;
      y -= lineHeight;
      lines.push({
        text: line,
        parts: parts.map((part) => ({ encoded: font.encodeText(part.text), x: x + part.x })),
        width,
        height,
        x,
        y: y + lift,
      });
      from += line.length + (remainder ? remainder.length - remainder.trimStart().length : 0);
      remaining = remainder?.trim();
    }
  }
  return { lineHeight, lines };
}
