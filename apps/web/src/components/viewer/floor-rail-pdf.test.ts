import { describe, expect, it } from "vitest";
import {
  buildRectanglesForMatch,
  normalizeTextItem,
  type PageTextData,
} from "./floor-rail-pdf";

describe("floor rail PDF helpers", () => {
  it("normalizes text items with usable PDF transforms", () => {
    expect(
      normalizeTextItem({
        str: "Panel A",
        width: 42,
        height: 9,
        transform: [1, 0, 0, 1, 10, 20, "ignored"],
      }),
    ).toEqual({
      str: "Panel A",
      width: 42,
      height: 9,
      transform: [1, 0, 0, 1, 10, 20],
    });

    expect(normalizeTextItem({ str: "missing transform" })).toBeNull();
  });

  it("builds rectangles for text matches using a PDF matrix transform", () => {
    const pageData: PageTextData = {
      text: "abcd efgh",
      viewportTransform: [1, 0, 0, 1, 0, 0],
      items: [
        { str: "abcd", width: 40, height: 8, transform: [1, 0, 0, 1, 0, 0] },
        { str: " efgh", width: 50, height: 8, transform: [1, 0, 0, 1, 0, 0] },
      ],
      ranges: [
        { start: 0, end: 4, itemIndex: 0 },
        { start: 4, end: 9, itemIndex: 1 },
      ],
    };

    const rectangles = buildRectanglesForMatch(
      pageData,
      1,
      2,
      () => [1, 0, 0, 10, 100, 200],
    );

    expect(rectangles).toEqual([
      {
        x: 110,
        y: 190,
        width: 20,
        height: 10,
      },
    ]);
  });

  it("splits rectangles across text items", () => {
    const pageData: PageTextData = {
      text: "abcdef",
      viewportTransform: [1, 0, 0, 1, 0, 0],
      items: [
        { str: "abc", width: 30, height: 8, transform: [1, 0, 0, 1, 0, 0] },
        { str: "def", width: 30, height: 8, transform: [1, 0, 0, 1, 0, 0] },
      ],
      ranges: [
        { start: 0, end: 3, itemIndex: 0 },
        { start: 3, end: 6, itemIndex: 1 },
      ],
    };

    const rectangles = buildRectanglesForMatch(pageData, 2, 3, (_left, right) =>
      right === pageData.items[0].transform
        ? [1, 0, 0, 8, 50, 100]
        : [1, 0, 0, 8, 90, 100],
    );

    expect(rectangles).toEqual([
      { x: 70, y: 92, width: 10, height: 8 },
      { x: 90, y: 92, width: 20, height: 8 },
    ]);
  });
});
