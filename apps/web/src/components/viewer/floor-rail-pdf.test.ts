import { describe, expect, it } from "vitest";
import {
  buildRectanglesForMatch,
  normalizeTextItem,
  normalizeTextStyles,
  resolveTextSegmentAdvance,
  resolveTextSegmentContext,
  type PageTextData,
  type TextMeasurer,
} from "./floor-rail-pdf";

const noMeasure: TextMeasurer = () => null;

function pageData(overrides: Partial<PageTextData> = {}): PageTextData {
  return {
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

  it("normalizes text styles to font families", () => {
    expect(
      normalizeTextStyles({
        g_d0_f1: { fontFamily: "sans-serif", ascent: 0.9 },
        g_d0_f2: { fontFamily: "   " },
        g_d0_f3: null,
      }),
    ).toEqual({ g_d0_f1: { fontFamily: "sans-serif" } });
    expect(normalizeTextStyles(undefined)).toEqual({});
  });

  it("detects word boundaries around a matched segment", () => {
    expect(resolveTextSegmentContext("abcd", 1, 2)).toEqual({
      startsAtBoundary: false,
      endsAtBoundary: false,
    });
    expect(resolveTextSegmentContext("ab cd", 3, 2)).toEqual({
      startsAtBoundary: true,
      endsAtBoundary: true,
    });
    expect(resolveTextSegmentContext("abcd", 0, 4)).toEqual({
      startsAtBoundary: true,
      endsAtBoundary: true,
    });
  });

  describe("resolveTextSegmentAdvance", () => {
    it("falls back to average glyph advance without a measurer", () => {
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

    it("uses measured prefix/width ratios for proportional fonts", () => {
      const widths: Record<string, number> = {
        iiWW: 60,
        ii: 10,
        // segment-end slice "iiWW" doubles as the full string here.
      };
      const measurer: TextMeasurer = (_font, text) => widths[text] ?? null;
      const advance = resolveTextSegmentAdvance({
        itemText: "iiWW",
        itemWidth: 40,
        fontHeight: 10,
        glyphCount: 4,
        relativeStart: 2,
        relativeLength: 2,
        measureTextWidth: measurer,
      });
      // Narrow "ii" prefix occupies 10/60 of the advance, so the highlight
      // starts at 40 * (1/6) instead of the average-glyph 20.
      expect(advance.method).toBe("canvas-ratio");
      expect(advance.start).toBeCloseTo(40 / 6, 4);
      expect(advance.width).toBeCloseTo(40 * (5 / 6), 4);
    });

    it("falls back when measurement returns unusable widths", () => {
      const measurer: TextMeasurer = (_font, text) => (text === "abcd" ? 40 : null);
      expect(
        resolveTextSegmentAdvance({
          itemText: "abcd",
          itemWidth: 40,
          fontHeight: 10,
          glyphCount: 4,
          relativeStart: 1,
          relativeLength: 2,
          measureTextWidth: measurer,
        }).method,
      ).toBe("average");
    });
  });

  it("builds ascent/padding-aware rectangles for text matches", () => {
    const rectangles = buildRectanglesForMatch(
      pageData(),
      1,
      2,
      () => [1, 0, 0, 10, 100, 200],
      noMeasure,
    );

    expect(rectangles).toHaveLength(1);
    const rect = rectangles[0];
    // Baseline x=100 + average advance 10, minus the internal left pad 0.08.
    expect(rect.x).toBeCloseTo(109.92, 2);
    expect(rect.width).toBeCloseTo(20 + 0.08 + 0.35, 2);
    // Font height 10: ascent 7.4 + topPad 0.35 above the baseline (the mock
    // matrix has +y ascent), descent 2.6 + bottomPad 1 on the other side.
    expect(rect.y).toBeCloseTo(200 - 3.6, 2);
    expect(rect.height).toBeCloseTo(10 + 0.35 + 1, 2);
  });

  it("splits rectangles across text items", () => {
    const data = pageData({
      text: "abcdef",
      items: [
        { str: "abc", width: 30, height: 8, transform: [1, 0, 0, 1, 0, 0] },
        { str: "def", width: 30, height: 8, transform: [1, 0, 0, 1, 0, 1] },
      ],
      ranges: [
        { start: 0, end: 3, itemIndex: 0 },
        { start: 3, end: 6, itemIndex: 1 },
      ],
    });

    const rectangles = buildRectanglesForMatch(
      data,
      2,
      3,
      (_left, right) =>
        right === data.items[0].transform
          ? [1, 0, 0, 8, 50, 100]
          : [1, 0, 0, 8, 90, 100],
      noMeasure,
    );

    expect(rectangles).toHaveLength(2);
    // First item: last glyph of "abc" (avg 10/glyph from x=50); the segment
    // ends at the item edge, so the boundary right pad (8 * 0.18) applies.
    expect(rectangles[0].x).toBeCloseTo(70 - 0.08, 2);
    expect(rectangles[0].width).toBeCloseTo(10 + 0.08 + 1.44, 2);
    // Second item: "de" from x=90 starts at the item edge (boundary left pad)
    // and ends mid-item before "f" (internal right pad 8 * 0.035).
    expect(rectangles[1].x).toBeCloseTo(90 - 0.25, 2);
    expect(rectangles[1].width).toBeCloseTo(20 + 0.25 + 0.28, 2);
  });

  it("scales item advance widths by the viewport scale", () => {
    const scale = 96 / 72;
    const data = pageData({
      viewportTransform: [scale, 0, 0, -scale, 0, 800],
      items: [{ str: "abcd", width: 30, height: 12, transform: [12, 0, 0, 12, 0, 0] }],
      ranges: [{ start: 0, end: 4, itemIndex: 0 }],
      text: "abcd",
    });

    const rectangles = buildRectanglesForMatch(
      data,
      1,
      2,
      () => [16, 0, 0, -16, 100, 200],
      noMeasure,
    );

    expect(rectangles).toHaveLength(1);
    const rect = rectangles[0];
    // 30 page units * 96/72 = 40px advance; one glyph in is 10px, so the
    // highlight starts near x=110 (not 107.5, which the unscaled width gave).
    const leftPad = Math.max(0.08 * scale, 16 * 0.006);
    expect(rect.x).toBeCloseTo(110 - leftPad, 2);
    // Negative-d matrix means the ascent extends upward on screen.
    const topPad = Math.max(0.35 * scale, 16 * 0.02);
    expect(rect.y).toBeCloseTo(200 - 16 * 0.74 - topPad, 2);
  });

  it("builds vertical rectangles for 90-degree rotated viewports", () => {
    const data = pageData({
      viewportTransform: [0, 1, 1, 0, 0, 0],
      items: [{ str: "abcd", width: 40, height: 12, transform: [12, 0, 0, 12, 0, 0] }],
      ranges: [{ start: 0, end: 4, itemIndex: 0 }],
      text: "abcd",
    });

    const rectangles = buildRectanglesForMatch(
      data,
      1,
      2,
      // Text advance runs along screen-y, glyph ascent along screen-x.
      () => [0, 12, 12, 0, 100, 200],
      noMeasure,
    );

    expect(rectangles).toHaveLength(1);
    const rect = rectangles[0];
    // The box must be taller than wide and track the advance along y.
    expect(rect.height).toBeGreaterThan(rect.width);
    expect(rect.y).toBeCloseTo(200 + 10 - 0.08, 2);
    expect(rect.height).toBeCloseTo(20 + 0.08 + 0.42, 2);
    // Across the glyph: ascent 12*0.74 + topPad on one side of x=100,
    // descent 12*0.26 + bottomPad on the other.
    expect(rect.x).toBeCloseTo(100 - (12 * 0.26 + 1.2), 2);
    expect(rect.width).toBeCloseTo(12 + 0.35 + 1.2, 2);
  });
});
