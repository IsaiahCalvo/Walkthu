import { describe, expect, it } from "vitest";
import {
  completePageIndices,
  movePageKeys,
  orderPages,
  parsePageOrder,
} from "./page-order";

const floorId = "11111111-1111-4111-8111-111111111111";
const assetId = "22222222-2222-4222-8222-222222222222";

describe("page display order", () => {
  it("retains page identities and places new or replaced asset pages after known pages", () => {
    const pages = [0, 1, 2].map((pageIndex) => ({
      floorId,
      assetId,
      pageIndex,
    }));
    expect(
      orderPages(pages, [pages[2], pages[0]]).map((page) => page.pageIndex),
    ).toEqual([2, 0, 1]);
    expect(orderPages(pages, [{ ...pages[2], assetId: "old-asset" }])).toEqual(
      pages,
    );
  });

  it("hides a deleted page without losing its source identity, and restores it when the saved layout is undone",()=>{
    const pages=[0,1,2].map(pageIndex=>({floorId,assetId,pageIndex}));
    const hidden=[pages[2],{...pages[0],hidden:true as const},pages[1]];
    expect(parsePageOrder(hidden)).toEqual(hidden);
    expect(orderPages(pages,hidden).map(page=>page.pageIndex)).toEqual([2,1]);
    expect(orderPages(pages,[])).toEqual(pages);
    expect(parsePageOrder([{...pages[0],hidden:false},pages[1]])).toBeNull();
  });

  it("moves a multi-page selection as an ordered block in either direction", () => {
    expect(
      movePageKeys(["a", "b", "c", "d", "e"], ["d", "b"], "e", "after"),
    ).toEqual(["a", "c", "e", "b", "d"]);
    expect(
      movePageKeys(["a", "b", "c", "d"], ["c", "d"], "a", "before"),
    ).toEqual(["c", "d", "a", "b"]);
    expect(movePageKeys(["a", "b"], ["a"], "a", "after")).toEqual(["a", "b"]);
  });

  it("rejects ambiguous and oversized persisted identities", () => {
    const page = { floorId, assetId, pageIndex: 0 };
    expect(parsePageOrder([page])).toEqual([page]);
    expect(parsePageOrder([page, page])).toBeNull();
    expect(parsePageOrder([{ ...page, hidden: true }])).toBeNull();
    expect(parsePageOrder([{ ...page, pageIndex: 0.1 }])).toBeNull();
    expect(parsePageOrder([{ ...page, assetId: "invalid" }])).toBeNull();
    expect(
      parsePageOrder(
        Array.from({ length: 2001 }, (_, pageIndex) => ({
          ...page,
          pageIndex,
        })),
      ),
    ).toBeNull();
  });

  it("never drops source pages when reconciling a saved order for export", () => {
    expect(completePageIndices(4, [3, 1, 1, -1, 99])).toEqual([3, 1, 0, 2]);
  });
});
