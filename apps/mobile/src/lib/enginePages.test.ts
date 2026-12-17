import { expect, it } from "vitest";
import { enginePages } from "./enginePages";
import { displayPages, readOrder } from "./planLayout";

const ADDED = 1_000_001;

it("lays out native's pages for the engine: file pages, copies, blank pages at their size, turns", () => {
  const order = readOrder([
    { floorId: "f", assetId: "a", pageIndex: 1, rotation: 90 },
    { floorId: "f", assetId: "a", pageIndex: ADDED, sourcePageIndex: 0 },
    { floorId: "f", assetId: "a", pageIndex: ADDED + 1, sourcePageIndex: 0, blank: true, widthPt: 300, heightPt: 400 },
    { floorId: "f", assetId: "a", pageIndex: 0 },
  ]);
  const sheets = displayPages({ floors: [{ id: "f", name: "F", active_asset_id: "a" }], order }, "f", 2, []);
  expect(enginePages("f", sheets, false)).toEqual([
    { key: "f:1", kind: "pdf", floorId: "f", pageIndex: 1, sourcePageIndex: 1, turn: 90 },
    { key: `f:${ADDED}`, kind: "pdf", floorId: "f", pageIndex: ADDED, sourcePageIndex: 0, turn: 0 },
    {
      key: `f:${ADDED + 1}`,
      kind: "blank",
      floorId: "f",
      pageIndex: ADDED + 1,
      widthPt: 300,
      heightPt: 400,
      sourcePageIndex: 0,
      turn: 0,
    },
    { key: "f:0", kind: "pdf", floorId: "f", pageIndex: 0, sourcePageIndex: 0, turn: 0 },
  ]);
});

it("keeps a blank page's picked size when the order is read back", () => {
  const [blank] = readOrder([
    { floorId: "f", assetId: "a", pageIndex: ADDED, sourcePageIndex: 0, blank: true, widthPt: 612, heightPt: 792 },
  ]);
  expect(blank).toMatchObject({ blank: true, aspect: 612 / 792, widthPt: 612, heightPt: 792 });
});

it("shows a photo floor as its one picture, and a page twice once", () => {
  expect(enginePages("p", [{ pageIndex: 0 }, { pageIndex: 3 }], true)).toEqual([
    { key: "p:0", kind: "image", floorId: "p", pageIndex: 0 },
  ]);
  expect(enginePages("f", [{ pageIndex: 0 }, { pageIndex: 0 }], false)).toHaveLength(1);
  // A copy with no source page has nothing to show.
  expect(enginePages("f", [{ pageIndex: ADDED }], false)).toEqual([]);
});
