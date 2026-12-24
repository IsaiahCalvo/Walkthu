import type { PageTextData } from "../floor-rail-pdf";
import { pickTextBetween } from "../text-highlight/text-highlight-tool";
import {
  mergeLineRects,
  quadFromRect,
  rectFromQuad,
  textHighlightStroke,
  type PctRect,
  type TextMarkup,
} from "@/lib/text-markup";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";

/** The words picked on one page: what they say and the line boxes they fill. */
export type PageTextPick = { pageKey: string; text: string; rects: PctRect[] };

/** Every page that holds part of the live text selection, in page order. */
export function pickedTextByPage(range: Range, owner: string): PageTextPick[] {
  const picks: PageTextPick[] = [];
  for (const layer of document.querySelectorAll<HTMLElement>("[data-pdf-text-selection-layer]")) {
    if (layer.dataset.pdfTextSelectionLayer !== owner || !range.intersectsNode(layer)) continue;
    const frame = layer.closest<HTMLElement>("[data-walkthru-page-key]");
    const pageKey = frame?.dataset.walkthruPageKey;
    const page = frame?.querySelector<HTMLElement>("[data-page-key]")?.getBoundingClientRect();
    if (!pageKey || !page || page.width <= 0 || page.height <= 0) continue;
    const words: string[] = [];
    const rects: PctRect[] = [];
    const nodes = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
      if (!range.intersectsNode(node)) continue;
      const part = document.createRange();
      part.selectNodeContents(node);
      if (node === range.startContainer) part.setStart(node, range.startOffset);
      if (node === range.endContainer) part.setEnd(node, range.endOffset);
      const text = part.toString();
      if (!text.trim()) continue;
      words.push(text);
      for (const box of part.getClientRects()) {
        rects.push({
          left: (box.left - page.left) / page.width,
          top: (box.top - page.top) / page.height,
          right: (box.right - page.left) / page.width,
          bottom: (box.bottom - page.top) / page.height,
        });
      }
    }
    const lines = mergeLineRects(rects).filter((line) => line.right > line.left && line.bottom > line.top);
    if (lines.length > 0) picks.push({ pageKey, text: words.join(" ").replace(/\s+/g, " ").trim(), rects: lines });
  }
  return picks;
}

// Two boxes read off the same words can differ by a hair at another zoom.
const NEAR = 0.002;

const sameLine = (a: PctRect, b: PctRect) =>
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 * Math.min(a.bottom - a.top, b.bottom - b.top);

/** True when a text mark lies on every word of the pick. */
export function markCoversPick(markup: TextMarkup, rects: readonly PctRect[]): boolean {
  const lines = markup.quads.map(rectFromQuad);
  return rects.every((rect) =>
    lines.some((line) => sameLine(line, rect) && line.left <= rect.left + NEAR && line.right >= rect.right - NEAR),
  );
}

/** True when a mark's own box is one of the picked lines: a link put on the words. */
export function boxesPickedLine(points: AnnotationStroke["points"], rects: readonly PctRect[]): boolean {
  const xs = points.map(({ xPct }) => xPct);
  const ys = points.map(({ yPct }) => yPct);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return rects.some(({ left, top, right, bottom }) =>
    [left, top, right, bottom].every((edge, index) => Math.abs(edge - box[index]!) < NEAR),
  );
}

/** The part of the pick that lies on a mark's line, if any. */
const cutOf = (line: PctRect, rects: readonly PctRect[]) =>
  rects.find((rect) => sameLine(line, rect) && rect.left < line.right && rect.right > line.left);

/** True when a text mark lies on some of the pick. */
export const markTouchesPick = (markup: TextMarkup, rects: readonly PctRect[]) =>
  markup.quads.some((quad) => cutOf(rectFromQuad(quad), rects) !== undefined);

/**
 * The mark without the picked words, or null when nothing of it is left.
 * Taking the middle out of a line leaves the words on each side marked.
 */
export function markWithoutPick(
  stroke: TextMarkStroke,
  pick: PageTextPick,
): AnnotationStroke | null {
  const kept = stroke.textMarkup.quads.map(rectFromQuad).flatMap((line) => {
    const cut = cutOf(line, pick.rects);
    if (!cut) return [line];
    return [
      { ...line, right: Math.min(line.right, cut.left) },
      { ...line, left: Math.max(line.left, cut.right) },
    ].filter((part) => part.right - part.left > NEAR);
  });
  if (kept.length === 0) return null;
  const text = stroke.textMarkup.text.replace(pick.text, " ").replace(/\s+/g, " ").trim();
  return withWords(stroke, { text, rects: kept });
}

type TextMarkStroke = AnnotationStroke & { textMarkup: TextMarkup };

/** The same mark, on other words. */
function withWords(stroke: TextMarkStroke, words: { text: string; rects: PctRect[] }): TextMarkStroke {
  const { points, geometry, textMarkup } = textHighlightStroke(words, stroke.color, stroke.textMarkup.kind);
  return {
    ...stroke,
    points,
    geometry,
    textMarkup: { ...stroke.textMarkup, text: textMarkup.text, quads: textMarkup.quads },
  };
}

/** The first and the last line a text mark covers. */
export function endLinesOf(markup: TextMarkup): { first: PctRect; last: PctRect } {
  const lines = markup.quads.map(rectFromQuad).sort((a, b) => a.top - b.top || a.left - b.left);
  return { first: lines[0]!, last: lines[lines.length - 1]! };
}

/**
 * A text mark with one end dragged to `to`: it covers the words from its other
 * end to there, also when the ends cross. Null where there are no words.
 */
export function stretchTextMark(
  stroke: TextMarkStroke,
  end: "start" | "end",
  to: { xPct: number; yPct: number },
  pageText: PageTextData,
): AnnotationStroke | null {
  const { first, last } = endLinesOf(stroke.textMarkup);
  const line = end === "start" ? last : first;
  const edge = end === "start" ? last.right : first.left;
  const pick = pickTextBetween(
    pageText,
    { xPct: end === "start" ? edge - NEAR : edge + NEAR, yPct: (line.top + line.bottom) / 2 },
    to,
  );
  if (!pick) return null;
  // The lines it was on keep their height, and the end that stays put its place.
  const before = stroke.textMarkup.quads.map(rectFromQuad);
  const rects = pick.rects.map((rect) => {
    const old = before.find((candidate) => sameLine(candidate, rect));
    const next = old ? { ...rect, top: old.top, bottom: old.bottom } : { ...rect };
    if (old === undefined || !sameLine(line, rect)) return next;
    if (Math.abs(rect.left - edge) < Math.abs(rect.right - edge)) next.left = edge;
    else next.right = edge;
    return next.right - next.left > NEAR ? next : { ...rect, top: old.top, bottom: old.bottom };
  });
  return withWords(stroke, { text: pick.text, rects });
}
