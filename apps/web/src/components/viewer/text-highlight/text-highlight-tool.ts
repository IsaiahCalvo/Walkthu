import {
  mergeLineRects,
  type PctRect,
  type TextTurn,
} from "@/lib/text-markup";
import {
  buildRectanglesForMatch,
  multiplyPdfMatrices,
  textOffsetAtPoint,
  type PageTextData,
} from "../floor-rail-pdf";

/**
 * Highlight text, after Survey's text highlight: drag across a sheet's own
 * words (or click one) and the words get a see-through colour band, line by
 * line. Works only where the sheet has real text; a scanned image has none.
 */
export { TEXT_HIGHLIGHT_OPACITY, textHighlightStroke } from "@/lib/text-markup";
// How far from a word (CSS px at 100%) a press still counts as on it.
const START_REACH_PX = 14;

type Point = { xPct: number; yPct: number };
type Measurer = Parameters<typeof buildRectanglesForMatch>[4];

/** `turn` is there only for words that don't read level. */
export type TextHighlightPick = { text: string; rects: PctRect[]; turn?: TextTurn };

/** The way most of the words read, by how far they run. */
export function turnOfMost(runs: ReadonlyArray<{ turn?: TextTurn; length: number }>): TextTurn {
  const total = new Map<TextTurn, number>();
  for (const { turn = 0, length } of runs) total.set(turn, (total.get(turn) ?? 0) + length);
  return [...total].reduce<[TextTurn, number]>((most, one) => (one[1] > most[1] ? one : most), [0, 0])[0];
}

function isWordChar(char: string | undefined) {
  return !!char && /[\p{L}\p{N}_'-]/u.test(char);
}

/** The words between two points on the sheet, or null where there are none. */
export function pickTextBetween(
  pageData: PageTextData,
  start: Point,
  end: Point,
  measureTextWidth?: Measurer,
): TextHighlightPick | null {
  const size = pageData.viewportSize;
  if (!size || !(size.width > 0) || !(size.height > 0)) return null;
  const at = (point: Point, reach: number) =>
    textOffsetAtPoint(pageData, point.xPct * size.width, point.yPct * size.height, reach);
  const a = at(start, START_REACH_PX);
  if (a === null) return null;
  const b = at(end, Infinity) ?? a;
  const text = pageData.text;
  let lo = Math.min(a, b);
  let hi = Math.max(a, b);
  if (lo === hi) {
    // A click picks the word under it, within its own run of text.
    const range =
      pageData.ranges.find((r) => r.start <= lo && lo < r.end) ??
      pageData.ranges.find((r) => r.end === lo);
    const floor = range?.start ?? 0;
    const ceiling = range?.end ?? text.length;
    while (lo > floor && isWordChar(text[lo - 1])) lo -= 1;
    while (hi < ceiling && isWordChar(text[hi])) hi += 1;
  }
  while (lo < hi && /\s/.test(text[lo]!)) lo += 1;
  while (hi > lo && /\s/.test(text[hi - 1]!)) hi -= 1;
  if (hi <= lo) return null;
  const boxes = buildRectanglesForMatch(
    pageData,
    lo,
    hi - lo,
    multiplyPdfMatrices,
    measureTextWidth,
  );
  const turn = turnOfMost(boxes.map((box) => ({ turn: box.turn, length: Math.max(box.width, box.height) })));
  const rects = mergeLineRects(
    boxes.map((box) => ({
      left: box.x / size.width,
      top: box.y / size.height,
      right: (box.x + box.width) / size.width,
      bottom: (box.y + box.height) / size.height,
    })),
    turn,
  );
  if (rects.length === 0) return null;
  return { text: textBetween(pageData, lo, hi), rects, ...(turn ? { turn } : {}) };
}

/** The words in [lo, hi), with a space where one run of text ends. */
function textBetween(pageData: PageTextData, lo: number, hi: number): string {
  const parts: string[] = [];
  for (const range of pageData.ranges) {
    if (range.end <= lo || range.start >= hi) continue;
    parts.push(pageData.text.slice(Math.max(lo, range.start), Math.min(hi, range.end)));
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
