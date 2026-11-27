import type { AnnotationStrokeShape } from "@/lib/walkthroughs";
import {
  mergeLineRects,
  quadFromRect,
  type PctRect,
  type TextMarkupKind,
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
export const TEXT_HIGHLIGHT_OPACITY = 0.4;
// How far from a word (CSS px at 100%) a press still counts as on it.
const START_REACH_PX = 14;

type Point = { xPct: number; yPct: number };
type Measurer = Parameters<typeof buildRectanglesForMatch>[4];

export type TextHighlightPick = { text: string; rects: PctRect[] };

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
  const rects = mergeLineRects(
    boxes.map((box) => ({
      left: box.x / size.width,
      top: box.y / size.height,
      right: (box.x + box.width) / size.width,
      bottom: (box.y + box.height) / size.height,
    })),
  );
  if (rects.length === 0) return null;
  return { text: textBetween(pageData, lo, hi), rects };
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

/** The saved mark: its quads, plus their outer box as the stroke's outline. */
export function textHighlightStroke(
  pick: TextHighlightPick,
  color: string,
  kind: TextMarkupKind = "highlight",
  opacity?: number,
): AnnotationStrokeShape {
  const left = Math.min(...pick.rects.map((rect) => rect.left));
  const top = Math.min(...pick.rects.map((rect) => rect.top));
  const right = Math.max(...pick.rects.map((rect) => rect.right));
  const bottom = Math.max(...pick.rects.map((rect) => rect.bottom));
  const points = [
    { xPct: left, yPct: top },
    { xPct: right, yPct: top },
    { xPct: right, yPct: bottom },
    { xPct: left, yPct: bottom },
    { xPct: left, yPct: top },
  ];
  const resolvedOpacity =
    kind === "highlight"
      ? typeof opacity === "number" && Number.isFinite(opacity) && opacity >= 0.1 && opacity <= 1
        ? opacity
        : TEXT_HIGHLIGHT_OPACITY
      : 1;
  return {
    points,
    geometry: { type: "centerline", segments: [points] },
    color,
    // Lines are drawn solid; only the highlight band is see-through.
    opacity: resolvedOpacity,
    widthPx: 1,
    textMarkup: {
      kind,
      text: pick.text.slice(0, 16_000),
      quads: pick.rects.map(quadFromRect),
    },
  };
}
