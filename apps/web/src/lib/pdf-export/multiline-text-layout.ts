import { TextAlignment, type PDFFont, type PDFHexString } from "pdf-lib";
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

/**
 * The longest start of `input` that ends before a whitespace character (or is
 * all of it) and is narrower than `maxWidth`. pdf-lib's own splitter tries the
 * whole remaining text first and measures and encodes it again for every word
 * it drops, which grows with the cube of the text length: a 4,000-character
 * Text box took about 10 seconds per call, so its PDF timed out (Walkthru #721).
 * This walks the break points forward and measures each candidate once.
 */
function splitOutLine(
  input: string,
  maxWidth: number,
  font: PDFFont,
  fontSize: number,
): { line: string; remainder: string | undefined } {
  const measure = (part: string) => font.widthOfTextAtSize(part, fontSize);
  let fitEnd = 0;
  for (let index = 1; index <= input.length; index++) {
    if (index < input.length && !/\s/.test(input[index]!)) continue;
    if (tabbedWidth(input.substring(0, index), measure) >= maxWidth) break;
    fitEnd = index;
  }
  if (fitEnd === 0) return { line: input, remainder: undefined };
  return { line: input.substring(0, fitEnd), remainder: input.substring(fitEnd) || undefined };
}

/**
 * Lays out text the way pdf-lib's `layoutMultilineText` does with a fixed font
 * size (same breaks, positions and line height), in time that grows with the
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
    let remaining: string | undefined = paragraph;
    while (remaining !== undefined) {
      const { line, remainder } = splitOutLine(remaining, bounds.width, font, fontSize);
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
      remaining = remainder?.trim();
    }
  }
  return { lineHeight, lines };
}
