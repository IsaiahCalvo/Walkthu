import { describe, expect, it, vi } from "vitest";
import {
  buildRectanglesForMatch,
  resolveMatchLineHeight,
  loadPageTextData,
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


describe("Source PDF text item joins", () => {
  const item = (str: string, x: number, y: number, hasEOL = false) => ({str, width: str.length * 5, height: 10, transform: [10, 0, 0, 10, x, y], hasEOL});
  async function load(items: unknown[]) {
    const page = {getTextContent: async () => ({items}), getViewport: () => ({width: 600, height: 800, transform: [1,0,0,-1,0,800]}), render: vi.fn()};
    const entry = {key: "floor:0", floorId: "floor", pageIndex: 0, sheetNumber: 1, title: "Page 1", nodeCount: 0, thumbnailHint: "PDF", assetFormat: "pdf" as const, signedUrl: "owned.pdf"};
    return (await loadPageTextData(entry, new Map([["owned.pdf", Promise.resolve({getPage: async () => page})]]), new Map()))!;
  }
  it("finds pages. Use once across native line breaks with two real glyph rectangles", async () => {
    const data = await load([item("pages.", 10, 700, true), item("Use", 10, 680)]);
    expect(data.text).toBe("pages. Use");
    expect(data.text.toLowerCase().split("pages. use")).toHaveLength(2);
    expect(data.ranges).toEqual([{start:0,end:6,itemIndex:0,textDivIndex:0},{start:7,end:10,itemIndex:1,textDivIndex:1}]);
    const rects = buildRectanglesForMatch(data, 0, 10, (a,b) => [b[0],b[1],-b[2],-b[3],b[4],800-b[5]], noMeasure);
    expect(rects).toHaveLength(2);
    expect(rects[0].x).toBeCloseTo(9.75);
    expect(rects[0].y).toBeCloseTo(92.25);
    expect(rects[1].y).toBeCloseTo(112.25);
    expect(rects[0].width).toBeCloseTo(32.05);
  });
  it("retains empty EOL and original item/text-div indices without spacing fragmented words", async () => {
    const data = await load([{type:"markedContent"}, item("pa", 10, 700), item("ges.",20,700), item("",40,700,true), item("Use",10,680)]);
    expect(data.text).toBe("pages. Use");
    expect(data.ranges.map(r=>[r.itemIndex,r.textDivIndex])).toEqual([[1,0],[2,1],[4,3]]);
    expect(buildRectanglesForMatch(data,7,3,(a,b)=>b,noMeasure)).toHaveLength(1);
  });
  it("uses Source baseline/gap/overlap thresholds and preserves existing whitespace", async () => {
    for (const [items,text] of [
      [[item("Card",10,700),item("Reader",40,700)],"Card Reader"],
      [[item("Card ",10,700,true),item("Reader",10,680)],"Card Reader"],
      [[item("Card",10,700),item(" Reader",30,700)],"Card Reader"],
      [[item("Card",10,700),item("Reader",10,680)],"Card Reader"],
      [[item("Card",10,700),item("Reader",10,700)],"Card Reader"],
      [[item("Read",10,700),item("er",30,700)],"Reader"],
    ] as const) expect((await load([...items])).text).toBe(text);
  });
});

describe("Source search line height", () => {
  it("uses matched item heights in PDF points, not padded multiline highlight height", () => {
    const data = pageData({text:"pages. Use",viewportTransform:[4/3,0,0,-4/3,0,1056],
      items:[{str:"pages.",height:13},{str:"Use",transform:[13,0,0,13,0,0]}],
      ranges:[{start:0,end:6,itemIndex:0},{start:7,end:10,itemIndex:1}]});
    expect(resolveMatchLineHeight(data,0,10)).toBe(13);
    expect(resolveMatchLineHeight(data,6,1)).toBeNull();
  });
});
