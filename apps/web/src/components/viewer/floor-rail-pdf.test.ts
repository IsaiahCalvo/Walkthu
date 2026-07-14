import { describe, expect, it, vi } from "vitest";
import {
  buildRectanglesForMatch,
  normalizeTextItem,
  normalizeTextStyles,
  resolveTextSegmentAdvance,
  type PageTextData,
  type TextMeasurer,
} from "./floor-rail-pdf";

const noMeasure: TextMeasurer = () => null;

function pageData(overrides: Partial<PageTextData> = {}): PageTextData {
  return {
    text: "abcd",
    viewportTransform: [1, 0, 0, 1, 0, 0],
    items: [
      {
        str: "abcd",
        width: 40,
        height: 10,
        transform: [1, 0, 0, 1, 0, 0],
        fontName: "g_d0_f1",
      },
    ],
    ranges: [{ start: 0, end: 4, itemIndex: 0 }],
    styles: { g_d0_f1: { fontFamily: "Test Sans" } },
    ...overrides,
  };
}

describe("floor rail PDF helpers", () => {
  it("normalizes text items with usable PDF transforms", () => {
    expect(
      normalizeTextItem({
        str: "Panel A",
        width: 42,
        height: 9,
        transform: [1, 0, 0, 1, 10, 20, "ignored"],
        fontName: "g_d0_f1",
      }),
    ).toEqual({
      str: "Panel A",
      width: 42,
      height: 9,
      transform: [1, 0, 0, 1, 10, 20],
      fontName: "g_d0_f1",
    });

    expect(normalizeTextItem({ str: "missing transform" })).toBeNull();
  });

  it("normalizes usable PDF font styles", () => {
    expect(
      normalizeTextStyles({
        g_d0_f1: { fontFamily: "sans-serif" },
        g_d0_f2: { fontFamily: "   " },
        g_d0_f3: null,
      }),
    ).toEqual({ g_d0_f1: { fontFamily: "sans-serif" } });
    expect(normalizeTextStyles(undefined)).toEqual({});
  });

  it("uses proportional canvas advances and safely falls back to averages", () => {
    const widths: Record<string, number> = { iiWW: 60, ii: 10 };
    const measure: TextMeasurer = (_font, text) => widths[text] ?? null;

    const proportional = resolveTextSegmentAdvance({
      itemText: "iiWW",
      itemWidth: 40,
      fontHeight: 10,
      glyphCount: 4,
      relativeStart: 2,
      relativeLength: 2,
      fontFamily: "Test Sans",
      measureTextWidth: measure,
    });
    expect(proportional.method).toBe("canvas-ratio");
    expect(proportional.start).toBeCloseTo(40 / 6, 8);
    expect(proportional.width).toBeCloseTo(40 * (5 / 6), 8);

    expect(
      resolveTextSegmentAdvance({
        itemText: "abcd",
        itemWidth: 40,
        fontHeight: 10,
        glyphCount: 4,
        relativeStart: 1,
        relativeLength: 2,
        measureTextWidth: noMeasure,
      }),
    ).toEqual({ start: 10, width: 20, method: "average" });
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

    const rectangles = buildRectanglesForMatch(pageData, 1, 2, () => [
      1, 0, 0, 10, 100, 200,
    ]);

    expect(rectangles).toHaveLength(1);
    expect(rectangles[0].x).toBeCloseTo(109.92, 2);
    expect(rectangles[0].y).toBeCloseTo(196.4, 2);
    expect(rectangles[0].width).toBeCloseTo(20.43, 2);
    expect(rectangles[0].height).toBeCloseTo(11.35, 2);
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

    const rectangles = buildRectanglesForMatch(
      pageData,
      2,
      3,
      (_left, right) =>
        right === pageData.items[0].transform
          ? [1, 0, 0, 8, 50, 100]
          : [1, 0, 0, 8, 90, 100],
    );

    expect(rectangles).toHaveLength(2);
    expect(rectangles[0].x).toBeCloseTo(69.92, 2);
    expect(rectangles[0].width).toBeCloseTo(11.52, 2);
    expect(rectangles[1].x).toBeCloseTo(89.75, 2);
    expect(rectangles[1].width).toBeCloseTo(20.53, 2);
  });

  it("scales item advances into the PDF viewport", () => {
    const scale = 96 / 72;
    const rectangles = buildRectanglesForMatch(
      pageData({
        viewportTransform: [scale, 0, 0, -scale, 0, 800],
        items: [
          {
            str: "abcd",
            width: 30,
            height: 12,
            transform: [12, 0, 0, 12, 0, 0],
          },
        ],
      }),
      1,
      2,
      () => [16, 0, 0, -16, 100, 200],
      noMeasure,
    );

    expect(rectangles).toHaveLength(1);
    expect(rectangles[0].x).toBeCloseTo(110, 0);
    expect(rectangles[0].width).toBeGreaterThan(19);
  });

  it("projects 90-degree text advances into vertical rectangles", () => {
    const rectangles = buildRectanglesForMatch(
      pageData({
        viewportTransform: [0, 1, 1, 0, 0, 0],
        items: [
          {
            str: "abcd",
            width: 40,
            height: 12,
            transform: [12, 0, 0, 12, 0, 0],
          },
        ],
      }),
      1,
      2,
      () => [0, 12, 12, 0, 100, 200],
      noMeasure,
    );

    expect(rectangles).toHaveLength(1);
    expect(rectangles[0].height).toBeGreaterThan(rectangles[0].width);
    expect(rectangles[0].y).toBeCloseTo(210, 0);
    expect(rectangles[0].height).toBeGreaterThan(19);
  });

  it("hard-limits proportional measurements across thousands of matches", () => {
    const text = "a".repeat(2_000);
    const data = pageData({
      text,
      items: [
        {
          str: text,
          width: 100,
          height: 10,
          transform: [1, 0, 0, 10, 0, 0],
          fontName: "g_d0_f1",
        },
      ],
      ranges: [{ start: 0, end: text.length, itemIndex: 0 }],
    });
    const measure = vi.fn((_font: string, value: string) => value.length * 5);

    for (let index = 0; index < text.length; index += 1) {
      buildRectanglesForMatch(
        data,
        index,
        1,
        () => [1, 0, 0, 10, 0, 20],
        measure,
      );
    }

    expect(measure).toHaveBeenCalledTimes(256);
  });
});
