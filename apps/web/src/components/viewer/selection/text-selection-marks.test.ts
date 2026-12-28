import { expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { textHighlightStroke, type TextMarkup } from "@/lib/text-markup";
import { fakePageText, fakeSidewaysText } from "../text-highlight/text-highlight-fixture";
import { boxesPickedLine, endLinesOf, markCoversPick, markWithoutPick, stretchTextMark } from "./text-selection-marks";

const row = (left: number, right: number, top = 0.1) => ({ left, right, top, bottom: top + 0.02 });
const highlight = textHighlightStroke(
  { text: "one two three", rects: [row(0.1, 0.7), row(0.1, 0.4, 0.13)] }, "#ffff00",
) as AnnotationStroke & { textMarkup: TextMarkup };

it("knows a mark that lies on every picked word", () => {
  expect(markCoversPick(highlight, [row(0.3, 0.5)])).toBe(true);
  expect(markCoversPick(highlight, [row(0.3, 0.5), row(0.1, 0.4, 0.13)])).toBe(true);
  expect(markCoversPick(highlight, [row(0.3, 0.8)])).toBe(false);
  expect(markCoversPick(highlight, [row(0.3, 0.5, 0.4)])).toBe(false);
});

it("takes picked words out of a mark and keeps the words on each side", () => {
  const left = markWithoutPick(highlight, { pageKey: "p", text: "two", rects: [row(0.3, 0.5)] })!;
  expect(left.textMarkup!.text).toBe("one three");
  expect(left.textMarkup!.quads.map(([a, b]) => [a.xPct, b.xPct])).toEqual([[0.1, 0.3], [0.5, 0.7], [0.1, 0.4]]);
  expect(left).toMatchObject({ color: "#ffff00", opacity: highlight.opacity });
});

it("removes the mark when all its words are picked", () => {
  const all = [row(0.1, 0.7), row(0.1, 0.4, 0.13)];
  expect(markWithoutPick(highlight, { pageKey: "p", text: "one two three", rects: all })).toBeNull();
});

it("stretches a mark over more words, or fewer, from either end", () => {
  // "Room 201 Lobby" and "Panel A" on a 600 x 400 page, 6 px a letter from x 100.
  const page = fakePageText();
  const x = (letters: number) => (100 + letters * 6) / 600;
  const mark = textHighlightStroke(
    { text: "201", rects: [{ left: x(5), right: x(8), top: 0.23, bottom: 0.27 }] }, "#15803d", "squiggly",
  ) as AnnotationStroke & { textMarkup: TextMarkup };
  const line = mark.textMarkup.quads[0]![0].yPct + 0.02;

  const longer = stretchTextMark(mark, "end", { xPct: x(14), yPct: line }, page)!;
  expect(longer.textMarkup).toMatchObject({ kind: "squiggly", text: "201 Lobby" });
  expect(longer.textMarkup!.quads[0]![0].xPct).toBeCloseTo(x(5));
  expect(longer.textMarkup!.quads[0]![1].xPct).toBeCloseTo(x(14));
  // The line keeps the height it had.
  expect(longer.textMarkup!.quads[0]![2].yPct).toBe(0.27);
  expect(longer.color).toBe("#15803d");

  expect(stretchTextMark(mark, "start", { xPct: x(0), yPct: line }, page)!.textMarkup!.text).toBe("Room 201");
  // Dragged past its own start, the mark covers the words on the other side.
  expect(stretchTextMark(mark, "end", { xPct: x(0), yPct: line }, page)!.textMarkup!.text.trim()).toBe("Room");
  // On to the next line.
  const two = stretchTextMark(mark, "end", { xPct: x(5), yPct: line + 0.05 }, page)!;
  expect(two.textMarkup!.quads).toHaveLength(2);
  expect(endLinesOf(two as typeof mark).last.right).toBeCloseTo(x(5));
});

it("finds a link that was put on the picked line", () => {
  const box = row(0.3, 0.5);
  const corners = [
    { xPct: box.left, yPct: box.top }, { xPct: box.right, yPct: box.top },
    { xPct: box.right, yPct: box.bottom }, { xPct: box.left, yPct: box.bottom },
  ];
  expect(boxesPickedLine(corners, [row(0.1, 0.2), box])).toBe(true);
  expect(boxesPickedLine(corners, [row(0.3, 0.6)])).toBe(false);
});

it("works along the words when they run up the page (KAL-1030)", () => {
  // "STAIR 2" from y 300 up to y 258 on a 400 px page, 6 px a letter.
  const y = (letters: number) => (300 - letters * 6) / 400;
  const at = (from: number, to: number) => ({ left: 0.068, right: 0.088, top: y(to), bottom: y(from) });
  const mark = textHighlightStroke({ text: "STAIR 2", rects: [at(0, 7)], turn: 270 }, "#0000ff", "underline") as AnnotationStroke & { textMarkup: TextMarkup };
  expect(markCoversPick(mark, [at(2, 4)])).toBe(true);
  expect(markCoversPick(mark, [at(5, 9)])).toBe(false);

  const left = markWithoutPick(mark, { pageKey: "p", text: "IR", rects: [at(3, 5)], turn: 270 })!;
  expect(left.rotationDeg).toBe(270);
  expect(left.textMarkup!.quads.map(([a, , b]) => [a.yPct, b.yPct].map((one) => Math.round(one * 4000) / 10)))
    .toEqual([[282, 300], [258, 270]]);

  const start = textHighlightStroke({ text: "STAIR", rects: [at(0, 5)], turn: 270 }, "#0000ff", "underline") as typeof mark;
  const longer = stretchTextMark(start, "end", { xPct: 0.078, yPct: y(7) + 0.001 }, fakeSidewaysText())!;
  expect(longer.textMarkup!.text).toBe("STAIR 2");
  expect(longer.rotationDeg).toBe(270);
  expect(longer.textMarkup!.quads[0]![2].yPct).toBeCloseTo(y(0));
  expect(longer.textMarkup!.quads[0]![0].yPct).toBeLessThan(y(6));
});
