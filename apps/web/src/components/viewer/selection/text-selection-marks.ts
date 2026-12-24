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

/**
 * The mark without the picked words, or null when nothing of it is left.
 * Taking the middle out of a line leaves the words on each side marked.
 */
export function markWithoutPick(
  stroke: AnnotationStroke & { textMarkup: TextMarkup },
  pick: PageTextPick,
): AnnotationStroke | null {
  const kept = stroke.textMarkup.quads.map(rectFromQuad).flatMap((line) => {
    const cut = pick.rects.find((rect) => sameLine(line, rect) && rect.left < line.right && rect.right > line.left);
    if (!cut) return [line];
    return [
      { ...line, right: Math.min(line.right, cut.left) },
      { ...line, left: Math.max(line.left, cut.right) },
    ].filter((part) => part.right - part.left > NEAR);
  });
  if (kept.length === 0) return null;
  const text = stroke.textMarkup.text.replace(pick.text, " ").replace(/\s+/g, " ").trim();
  const next = textHighlightStroke({ text, rects: kept }, stroke.color, stroke.textMarkup.kind);
  return {
    ...stroke,
    points: next.points,
    geometry: next.geometry,
    textMarkup: { ...stroke.textMarkup, text: next.textMarkup.text, quads: kept.map(quadFromRect) },
  };
}
