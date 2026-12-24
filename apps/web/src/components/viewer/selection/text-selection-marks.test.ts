import { expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { textHighlightStroke, type TextMarkup } from "@/lib/text-markup";
import { markCoversPick, markWithoutPick } from "./text-selection-marks";

const row = (left: number, right: number, top = 0.1) => ({ left, right, top, bottom: top + 0.02 });
const highlight = textHighlightStroke(
  { text: "one two three", rects: [row(0.1, 0.7), row(0.1, 0.4, 0.13)] }, "#ffff00",
) as AnnotationStroke & { textMarkup: TextMarkup };

it("knows a mark that lies on every picked word", () => {
  expect(markCoversPick(highlight.textMarkup, [row(0.3, 0.5)])).toBe(true);
  expect(markCoversPick(highlight.textMarkup, [row(0.3, 0.5), row(0.1, 0.4, 0.13)])).toBe(true);
  expect(markCoversPick(highlight.textMarkup, [row(0.3, 0.8)])).toBe(false);
  expect(markCoversPick(highlight.textMarkup, [row(0.3, 0.5, 0.4)])).toBe(false);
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
