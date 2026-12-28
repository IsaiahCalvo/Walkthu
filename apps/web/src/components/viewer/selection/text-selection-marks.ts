import type { PageTextData } from "../floor-rail-pdf";
import { pickTextBetween, turnOfMost } from "../text-highlight/text-highlight-tool";
import {
  mergeLineRects,
  quadFromRect,
  rectFromQuad,
  textHighlightStroke,
  textTurnOf,
  turnRect,
  turnToward,
  type PctRect,
  type TextMarkup,
  type TextTurn,
} from "@/lib/text-markup";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";

/** The words picked on one page: what they say, the line boxes they fill, and which way they read when not level. */
export type PageTextPick = { pageKey: string; text: string; rects: PctRect[]; turn?: TextTurn };

/** Which way a run of text reads on screen, from its first letter to its last. */
function turnOfRun(run: Range): TextTurn {
  const node = run.startContainer;
  if (run.endOffset - run.startOffset < 2) return 0;
  const letter = (at: number) => {
    const one = document.createRange();
    one.setStart(node, at);
    one.setEnd(node, at + 1);
    return one.getClientRects()[0];
  };
  const [first, last] = [letter(run.startOffset), letter(run.endOffset - 1)];
  return first && last ? turnToward(last.left + last.right - first.left - first.right, last.top + last.bottom - first.top - first.bottom) : 0;
}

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
    const runs: { turn: TextTurn; length: number }[] = [];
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
      runs.push({ turn: turnOfRun(part), length: text.length });
      for (const box of part.getClientRects()) {
        rects.push({
          left: (box.left - page.left) / page.width,
          top: (box.top - page.top) / page.height,
          right: (box.right - page.left) / page.width,
          bottom: (box.bottom - page.top) / page.height,
        });
      }
    }
    const turn = turnOfMost(runs);
    const lines = mergeLineRects(rects, turn).filter((line) => line.right > line.left && line.bottom > line.top);
    if (lines.length > 0) picks.push({ pageKey, text: words.join(" ").replace(/\s+/g, " ").trim(), rects: lines, ...(turn ? { turn } : {}) });
  }
  return picks;
}

// Two boxes read off the same words can differ by a hair at another zoom.
const NEAR = 0.002;

const sameLine = (a: PctRect, b: PctRect) =>
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 * Math.min(a.bottom - a.top, b.bottom - b.top);

/** Boxes as they lie when their words are level, so a line runs left to right. */
const levelled = (rects: readonly PctRect[], turn: TextTurn) => rects.map((rect) => turnRect(rect, 360 - turn));
const linesOf = (stroke: TextMarkStroke, turn = textTurnOf(stroke)) => levelled(stroke.textMarkup.quads.map(rectFromQuad), turn);

/** True when a text mark lies on every word of the pick. */
export function markCoversPick(stroke: TextMarkStroke, rects: readonly PctRect[]): boolean {
  const lines = linesOf(stroke);
  return levelled(rects, textTurnOf(stroke)).every((rect) =>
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
export const markTouchesPick = (stroke: TextMarkStroke, rects: readonly PctRect[]) =>
  linesOf(stroke).some((line) => cutOf(line, levelled(rects, textTurnOf(stroke))) !== undefined);

/**
 * The mark without the picked words, or null when nothing of it is left.
 * Taking the middle out of a line leaves the words on each side marked.
 */
export function markWithoutPick(
  stroke: TextMarkStroke,
  pick: PageTextPick,
): AnnotationStroke | null {
  const turn = textTurnOf(stroke);
  const picked = levelled(pick.rects, turn);
  const kept = linesOf(stroke).flatMap((line) => {
    const cut = cutOf(line, picked);
    if (!cut) return [line];
    return [
      { ...line, right: Math.min(line.right, cut.left) },
      { ...line, left: Math.max(line.left, cut.right) },
    ].filter((part) => part.right - part.left > NEAR);
  });
  if (kept.length === 0) return null;
  const text = stroke.textMarkup.text.replace(pick.text, " ").replace(/\s+/g, " ").trim();
  return withWords(stroke, { text, rects: kept.map((line) => turnRect(line, turn)), turn });
}

export type TextMarkStroke = AnnotationStroke & { textMarkup: TextMarkup };

/** The same mark, on other words. */
function withWords(stroke: TextMarkStroke, words: { text: string; rects: PctRect[]; turn: TextTurn }): TextMarkStroke {
  const { points, geometry, textMarkup, rotationDeg } = textHighlightStroke(words, stroke.color, stroke.textMarkup.kind);
  const { rotationDeg: _old, ...rest } = stroke;
  return {
    ...rest,
    points,
    geometry,
    ...(rotationDeg ? { rotationDeg } : {}),
    textMarkup: { ...stroke.textMarkup, text: textMarkup.text, quads: textMarkup.quads },
  };
}

/** The first and the last line a text mark covers, as they lie when their words are level. */
export function endLinesOf(stroke: TextMarkStroke, turn = textTurnOf(stroke)): { first: PctRect; last: PctRect } {
  const lines = linesOf(stroke, turn).sort((a, b) => a.top - b.top || a.left - b.left);
  return { first: lines[0]!, last: lines[lines.length - 1]! };
}

/** A spot on the page, from where it lies when the words are level. */
export function spotOf(across: number, down: number, turn: TextTurn): { xPct: number; yPct: number } {
  const { left, top } = turnRect({ left: across, right: across, top: down, bottom: down }, turn);
  return { xPct: left, yPct: top };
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
  const turn = textTurnOf(stroke);
  const { first, last } = endLinesOf(stroke);
  const line = end === "start" ? last : first;
  const edge = end === "start" ? last.right : first.left;
  const pick = pickTextBetween(pageText, spotOf(end === "start" ? edge - NEAR : edge + NEAR, (line.top + line.bottom) / 2, turn), to);
  if (!pick) return null;
  // The lines it was on keep their height, and the end that stays put its place.
  const before = linesOf(stroke);
  const rects = levelled(pick.rects, turn).map((rect) => {
    const old = before.find((candidate) => sameLine(candidate, rect));
    const next = old ? { ...rect, top: old.top, bottom: old.bottom } : { ...rect };
    if (old === undefined || !sameLine(line, rect)) return next;
    if (Math.abs(rect.left - edge) < Math.abs(rect.right - edge)) next.left = edge;
    else next.right = edge;
    return next.right - next.left > NEAR ? next : { ...rect, top: old.top, bottom: old.bottom };
  });
  return withWords(stroke, { text: pick.text, rects: rects.map((rect) => turnRect(rect, turn)), turn: pick.turn ?? 0 });
}
