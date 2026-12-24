import { describe, expect, it } from "vitest";
import {
  buildPageOrder,
  floorExportPageLayout,
  hiddenPageKeys,
  isNaturalPageOrder,
  movePageKeys,
  orderPages,
  addedBlankPages,
  blankPageSizePt,
  addedPages,
  nextAddedPageIndex,
  pageRotations,
  parsePageOrder,
  turnPageRotation,
} from "./page-order";

const floorA = "00000000-0000-4000-8000-00000000000a";
const floorB = "00000000-0000-4000-8000-00000000000b";
const assetA = "00000000-0000-4000-8000-0000000000a1";
const assetB = "00000000-0000-4000-8000-0000000000b1";
const pages = [
  { floorId: floorA, assetId: assetA, pageIndex: 0 },
  { floorId: floorA, assetId: assetA, pageIndex: 1 },
  { floorId: floorA, assetId: assetA, pageIndex: 2 },
  { floorId: floorB, assetId: assetB, pageIndex: 0 },
];
const key = (p: { floorId: string; pageIndex: number }) => `${p.floorId}:${p.pageIndex}`;

describe("page order", () => {
  it("reads only a list it can trust", () => {
    expect(parsePageOrder([])).toEqual([]);
    expect(parsePageOrder([{ floorId: floorA, assetId: assetA, pageIndex: 1, hidden: true }])).toEqual([
      { floorId: floorA, assetId: assetA, pageIndex: 1, hidden: true },
    ]);
    expect(parsePageOrder([{ floorId: floorA, assetId: assetA, pageIndex: 1, hidden: false }])).toBeNull();
    expect(parsePageOrder([{ floorId: "x", assetId: assetA, pageIndex: 1 }])).toBeNull();
    expect(
      parsePageOrder([
        { floorId: floorA, assetId: assetA, pageIndex: 1 },
        { floorId: floorA, assetId: assetA, pageIndex: 1 },
      ]),
    ).toBeNull();
    expect(parsePageOrder(null)).toBeNull();
    // A copied page names the file page it shows.
    expect(parsePageOrder([{ floorId: floorA, assetId: assetA, pageIndex: 1_000_001, sourcePageIndex: 0 }])).toEqual([
      { floorId: floorA, assetId: assetA, pageIndex: 1_000_001, sourcePageIndex: 0 },
    ]);
  });

  it("puts listed pages first, then the rest in natural order, and drops deleted ones", () => {
    const order = [
      { floorId: floorB, assetId: assetB, pageIndex: 0 },
      { floorId: floorA, assetId: assetA, pageIndex: 2 },
      { floorId: floorA, assetId: assetA, pageIndex: 0, hidden: true as const },
    ];
    expect(orderPages(pages, order).map(key)).toEqual([
      `${floorB}:0`,
      `${floorA}:2`,
      `${floorA}:1`,
    ]);
    expect(hiddenPageKeys(pages, order)).toEqual(new Set([`${floorA}:0`]));
  });

  it("ignores references to a floor's older file", () => {
    const order = [
      { floorId: floorA, assetId: assetB, pageIndex: 2 },
      { floorId: floorA, assetId: assetB, pageIndex: 0, hidden: true as const },
    ];
    expect(orderPages(pages, order)).toEqual(pages);
    expect(isNaturalPageOrder(pages, order)).toBe(true);
  });

  it("moves a page before or after another", () => {
    const keys = pages.map(key);
    expect(movePageKeys(keys, [keys[0]!], keys[2]!, "after")).toEqual([keys[1], keys[2], keys[0], keys[3]]);
    expect(movePageKeys(keys, [keys[3]!], keys[0]!, "before")).toEqual([keys[3], keys[0], keys[1], keys[2]]);
    expect(movePageKeys(keys, [keys[1]!], keys[1]!, "before")).toEqual(keys);
  });

  it("builds the full list with deleted pages last and keeps one page", () => {
    const visible = [`${floorB}:0`, `${floorA}:0`, `${floorA}:2`];
    expect(buildPageOrder(pages, visible, new Set([`${floorA}:1`]))).toEqual([
      { floorId: floorB, assetId: assetB, pageIndex: 0 },
      { floorId: floorA, assetId: assetA, pageIndex: 0 },
      { floorId: floorA, assetId: assetA, pageIndex: 2 },
      { floorId: floorA, assetId: assetA, pageIndex: 1, hidden: true },
    ]);
    expect(buildPageOrder(pages, [], new Set(pages.map(key)))).toBeNull();
    // A page that is neither shown nor deleted means the caller lost track.
    expect(buildPageOrder(pages, visible, new Set())).toBeNull();
  });

  it("tells a natural order apart from a changed one", () => {
    expect(isNaturalPageOrder(pages, [])).toBe(true);
    expect(isNaturalPageOrder(pages, buildPageOrder(pages, pages.map(key), new Set())!)).toBe(true);
    expect(isNaturalPageOrder(pages, [{ floorId: floorA, assetId: assetA, pageIndex: 1 }])).toBe(false);
    expect(isNaturalPageOrder(pages, [{ floorId: floorB, assetId: assetB, pageIndex: 0, hidden: true }])).toBe(false);
  });

  it("gives each floor's export its visible pages in display order", () => {
    const order = [
      { floorId: floorA, assetId: assetA, pageIndex: 2 },
      { floorId: floorB, assetId: assetB, pageIndex: 0 },
      { floorId: floorA, assetId: assetA, pageIndex: 0 },
      { floorId: floorA, assetId: assetA, pageIndex: 1, hidden: true as const },
    ];
    expect(floorExportPageLayout(floorA, assetA, 3, order)).toEqual([2, 0]);
    expect(floorExportPageLayout(floorA, assetA, 4, order)).toEqual([2, 0, 3]);
    expect(floorExportPageLayout(floorB, assetB, 1, order)).toEqual([0]);
  });

  it("keeps page turns through reading, saving and moving", () => {
    expect(parsePageOrder([{ floorId: floorA, assetId: assetA, pageIndex: 1, rotation: 90 }])).toEqual([
      { floorId: floorA, assetId: assetA, pageIndex: 1, rotation: 90 },
    ]);
    expect(parsePageOrder([{ floorId: floorA, assetId: assetA, pageIndex: 1, rotation: 45 }])).toBeNull();
    expect(parsePageOrder([{ floorId: floorA, assetId: assetA, pageIndex: 1, rotation: 0 }])).toBeNull();

    const visible = pages.map(key);
    const saved = buildPageOrder(pages, visible.slice(0, 3), new Set([key(pages[3])]), new Map([
      [key(pages[1]), 270],
      [key(pages[3]), 180],
      [key(pages[2]), 0],
    ]))!;
    expect(saved[1]).toEqual({ floorId: floorA, assetId: assetA, pageIndex: 1, rotation: 270 });
    expect(saved[2]).toEqual({ floorId: floorA, assetId: assetA, pageIndex: 2 });
    expect(saved[3]).toEqual({ floorId: floorB, assetId: assetB, pageIndex: 0, hidden: true, rotation: 180 });
    expect(pageRotations(pages, saved)).toEqual({ [key(pages[1])]: 270, [key(pages[3])]: 180 });
  });

  it("treats a turned page as a changed layout, and forgets turns of a replaced file", () => {
    const turned = [{ floorId: floorA, assetId: assetA, pageIndex: 0, rotation: 90 as const }];
    expect(isNaturalPageOrder(pages, turned)).toBe(false);
    const replaced = [{ floorId: floorA, assetId: assetB, pageIndex: 0, rotation: 90 as const }];
    expect(pageRotations(pages, replaced)).toEqual({});
    expect(isNaturalPageOrder(pages, replaced)).toBe(true);
  });

  it("turns a page a quarter at a time both ways", () => {
    expect(turnPageRotation(undefined, 1)).toBe(90);
    expect(turnPageRotation(270, 1)).toBe(0);
    expect(turnPageRotation(0, -1)).toBe(270);
    expect(turnPageRotation(180, -1)).toBe(90);
  });

  it("keeps blank pages, which name the file page they are sized from", () => {
    const blank = { floorId: floorA, assetId: assetA, pageIndex: 1000001, sourcePageIndex: 2, blank: true };
    expect(parsePageOrder([blank])).toEqual([blank]);
    // An added index needs a source page, and only added indices may name one.
    expect(parsePageOrder([{ ...blank, sourcePageIndex: undefined }])).toBeNull();
    expect(parsePageOrder([{ floorId: floorA, assetId: assetA, pageIndex: 1, sourcePageIndex: 0 }])).toBeNull();
    expect(parsePageOrder([{ ...blank, blank: false }])).toBeNull();

    const withBlank = [...pages, blank];
    const visible = [key(pages[0]), key(blank), key(pages[1]), key(pages[2]), key(pages[3])];
    const order = buildPageOrder(withBlank, visible, new Set())!;
    expect(order[1]).toEqual(blank);
    expect(isNaturalPageOrder(withBlank, order)).toBe(false);
    expect(orderPages(withBlank, order).map(key)).toEqual(visible);
    expect(addedBlankPages(floorA, assetA, order)).toEqual([blank]);
    expect(addedBlankPages(floorA, assetB, order)).toEqual([]);
    expect(floorExportPageLayout(floorA, assetA, 3, order)).toEqual([0, 1000001, 1, 2]);
    expect(nextAddedPageIndex(withBlank, floorA)).toBe(1000002);
    expect(nextAddedPageIndex(withBlank, floorB)).toBe(1000001);
  });

  it("keeps a blank page's picked size, and only on a blank page", () => {
    const blank = { floorId: floorA, assetId: assetA, pageIndex: 1000001, sourcePageIndex: 2, blank: true, widthPt: 1728, heightPt: 2592 };
    expect(parsePageOrder([blank])).toEqual([blank]);
    expect(parsePageOrder([{ ...blank, heightPt: undefined }])).toBeNull();
    expect(parsePageOrder([{ ...blank, widthPt: 10 }])).toBeNull();
    expect(parsePageOrder([{ ...blank, widthPt: 20_000 }])).toBeNull();
    expect(parsePageOrder([{ ...blank, blank: undefined }])).toBeNull();
    const withBlank = [...pages, blank];
    const order = buildPageOrder(withBlank, [key(blank), ...pages.map(key)], new Set())!;
    expect(order[0]).toEqual(blank);
    expect(blankPageSizePt(blank)).toEqual({ widthPt: 1728, heightPt: 2592 });
    expect(blankPageSizePt({ ...blank, blank: undefined })).toBeUndefined();
  });

  it("keeps copied pages, which show the file page they name, in display and export order", () => {
    const copy = { floorId: floorA, assetId: assetA, pageIndex: 1000003, sourcePageIndex: 1 };
    const withCopy = [...pages, copy];
    const visible = [key(pages[0]), key(pages[1]), key(copy), key(pages[2]), key(pages[3])];
    const order = buildPageOrder(withCopy, visible, new Set())!;
    expect(order[2]).toEqual(copy);
    expect(addedPages(floorA, assetA, order)).toEqual([copy]);
    expect(addedBlankPages(floorA, assetA, order)).toEqual([]);
    expect(floorExportPageLayout(floorA, assetA, 3, order)).toEqual([0, 1, 1000003, 2]);
    // Indices still holding rows from an undone copy are skipped.
    expect(nextAddedPageIndex(withCopy, floorA, [1000007])).toBe(1000008);
  });

  it("keeps a blank page's paper, and no other page has one", () => {
    const blank = { floorId: floorA, assetId: assetA, pageIndex: 1000001, sourcePageIndex: 0, blank: true, paper: "notebook" };
    expect(parsePageOrder([blank])).toEqual([blank]);
    expect(parsePageOrder([{ ...blank, paper: "Not a paper" }])).toBeNull();
    expect(parsePageOrder([{ floorId: floorA, assetId: assetA, pageIndex: 0, paper: "notebook" }])).toBeNull();
  });
});
