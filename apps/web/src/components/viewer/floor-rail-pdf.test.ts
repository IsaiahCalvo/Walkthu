import { describe, expect, it, vi } from "vitest";
import { createSnippet } from "./floor-rail-model";
import {
  buildPageTextData,
  buildRectanglesForMatch,
  loadPageTextData,
  multiplyPdfMatrices,
  normalizeTextItem,
  normalizeTextStyles,
  resolveTextSegmentAdvance,
  type PageTextData,
  type TextMeasurer,
} from "./floor-rail-pdf";
import { searchMatchStarts } from "./search-match-options";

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

  it("inserts spaces between neighbouring plan labels on EOL, baseline change, or spatial gap (#428)", async () => {
    const built = await buildPageTextData({
      getViewport: () => ({
        width: 800,
        height: 600,
        transform: [1, 0, 0, -1, 0, 600],
      }),
      getTextContent: async () => ({
        items: [
          // Separate labels split by hasEOL
          { str: "PLAN", width: 28, height: 10, transform: [10, 0, 0, 10, 40, 500], hasEOL: true },
          { str: "STAIR", width: 32, height: 10, transform: [10, 0, 0, 10, 40, 486], hasEOL: false },
          // Empty EOL marker between two items
          { str: "", width: 0, height: 0, transform: [10, 0, 0, 10, 72, 486], hasEOL: true },
          // Separate labels on different baselines without hasEOL
          { str: "MULTI-PURPOSE", width: 82, height: 10, transform: [10, 0, 0, 10, 120, 440] },
          { str: "ELEM", width: 28, height: 10, transform: [10, 0, 0, 10, 120, 424] },
          // Separate labels on the same baseline with a horizontal gap
          { str: "CORRIDOR", width: 52, height: 10, transform: [10, 0, 0, 10, 220, 424] },
          { str: "ROOMS 1-4", width: 58, height: 10, transform: [10, 0, 0, 10, 290, 424] },
        ],
      }),
    });

    expect(built.text).toBe("PLAN STAIR MULTI-PURPOSE ELEM CORRIDOR ROOMS 1-4");

    const planStairMatches = searchMatchStarts(built.text, "PLAN STAIR");
    expect(planStairMatches).toEqual([0]);

    const multiElemMatches = searchMatchStarts(built.text, "MULTI-PURPOSE ELEM");
    expect(multiElemMatches).toEqual([11]);

    const excerpt = createSnippet(built.text, planStairMatches[0]!, "PLAN STAIR".length);
    expect(excerpt.snippet).toContain("PLAN STAIR");
    expect(excerpt.snippet).toContain("MULTI-PURPOSE ELEM");
    expect(excerpt.snippet).not.toContain("PLANSTAIR");
    expect(excerpt.snippet).not.toContain("MULTI-PURPOSEELEM");
  });

  it("keeps mid-word kerning splits joined and avoids double spaces (#428)", async () => {
    const built = await buildPageTextData({
      getViewport: () => ({
        width: 800,
        height: 600,
        transform: [1, 0, 0, -1, 0, 600],
      }),
      getTextContent: async () => ({
        items: [
          // Mid-word kerning split on the same baseline with ~0 gap
          { str: "CL", width: 14, height: 10, transform: [10, 0, 0, 10, 100, 300] },
          { str: "OS", width: 15, height: 10, transform: [10, 0, 0, 10, 113.7, 300] },
          { str: "ET", width: 13, height: 10, transform: [10, 0, 0, 10, 129.4, 300] },
          // Already space-delimited labels
          { str: " ", width: 3, height: 10, transform: [10, 0, 0, 10, 142.4, 300] },
          { str: "ROOM ", width: 34, height: 10, transform: [10, 0, 0, 10, 145.4, 300], hasEOL: true },
          { str: "101", width: 18, height: 10, transform: [10, 0, 0, 10, 145.4, 286] },
        ],
      }),
    });

    expect(built.text).toBe("CLOSET ROOM 101");
    expect(searchMatchStarts(built.text, "CLOSET")).toEqual([0]);
    expect(searchMatchStarts(built.text, "CLOSET ROOM 101")).toEqual([0]);
  });

  it("keeps highlight rectangles accurate for both cross-label and later single-word matches after inserted spaces (#428)", async () => {
    const built = await buildPageTextData({
      getViewport: () => ({
        width: 800,
        height: 600,
        transform: [1, 0, 0, -1, 0, 600],
      }),
      getTextContent: async () => ({
        items: [
          { str: "PLAN", width: 40, height: 10, transform: [10, 0, 0, 10, 50, 500], hasEOL: true },
          { str: "STAIR", width: 50, height: 10, transform: [10, 0, 0, 10, 50, 480], hasEOL: true },
          { str: "CLOSET", width: 60, height: 10, transform: [10, 0, 0, 10, 200, 400] },
        ],
      }),
    });

    expect(built.text).toBe("PLAN STAIR CLOSET");

    // Cross-label match produces one rect per label (skipping the synthetic space).
    const crossIndex = searchMatchStarts(built.text, "PLAN STAIR")[0]!;
    const crossRects = buildRectanglesForMatch(
      built,
      crossIndex,
      "PLAN STAIR".length,
      multiplyPdfMatrices,
      noMeasure,
    );
    expect(crossRects).toHaveLength(2);
    expect(crossRects[0]!.x).toBeCloseTo(50, 0);
    expect(crossRects[0]!.width).toBeGreaterThan(39);
    expect(crossRects[1]!.x).toBeCloseTo(50, 0);
    expect(crossRects[1]!.width).toBeGreaterThan(49);
    expect(crossRects[1]!.y).toBeGreaterThan(crossRects[0]!.y);

    // Single-word match after two synthetic spaces maps precisely onto CLOSET.
    const closetIndex = searchMatchStarts(built.text, "CLOSET")[0]!;
    expect(closetIndex).toBe(11);
    const closetRects = buildRectanglesForMatch(
      built,
      closetIndex,
      "CLOSET".length,
      multiplyPdfMatrices,
      noMeasure,
    );
    expect(closetRects).toHaveLength(1);
    expect(closetRects[0]!.x).toBeCloseTo(200, 0);
    expect(closetRects[0]!.width).toBeGreaterThan(59);
  });
});

it("reads a copied page's words from the page it copies, and none from an added blank page", async () => {
  const getPage = vi.fn(async () => ({
    getViewport: () => ({ transform: [1, 0, 0, 1, 0, 0], width: 100, height: 100 }),
    getTextContent: async () => ({ items: [{ str: "STAIR A", width: 40, height: 10, transform: [1, 0, 0, 1, 0, 0] }], styles: {} }),
  }));
  const entry = {
    key: "f:1000001", floorId: "f", pageIndex: 1000001, sourcePageIndex: 2, sheetNumber: 4, title: "", nodeCount: 0,
    thumbnailHint: "PDF", assetFormat: "pdf", signedUrl: "https://example.com/a.pdf",
  };
  const pdfs = { get: () => Promise.resolve({ getPage }), set: () => {}, has: () => true } as never;
  expect((await loadPageTextData(entry, pdfs, new Map()))?.text).toBe("STAIR A");
  expect(getPage).toHaveBeenCalledWith(3);
  expect(await loadPageTextData({ ...entry, blank: true }, pdfs, new Map())).toBeNull();
});
