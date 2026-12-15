import { expect, it } from "vitest";
import { displayPages, naturalIndices, readOrder, turnedFrame, turnPoint, unturnTravel } from "./planLayout";

const ref = { floorId: "f", assetId: "a", pageIndex: 0 };
const floors = [{ id: "f", name: "First", active_asset_id: "a" }];
const node = { floor_id: "f", page_index: 0, deleted_at: null };

it("never expands a sparse web copy into a million page cards", () => {
  expect(naturalIndices(2, [1_000_001, 195, 1_000_001, -1, 2.5, NaN].map(page_index => ({ page_index }))))
    .toEqual([0, 1, 195, 1_000_001]);
});

it("orders copies and sized blanks ahead of unlisted pages and omits hidden pages and deleted nodes", () => {
  const order = readOrder([
    { ...ref, pageIndex: 1_000_001, sourcePageIndex: 1, rotation: 90 },
    { ...ref, pageIndex: 1_000_002, sourcePageIndex: 0, blank: true, widthPt: 612, heightPt: 792 },
    { ...ref, hidden: true },
    { ...ref, floorId: "other", pageIndex: 1, hidden: true },
    { ...ref, assetId: "old", pageIndex: 2, hidden: true },
    { ...ref, pageIndex: 1_000_003 },
  ]);
  const pages = displayPages({ floors, order }, "f", 3, [
    node, { ...node, floor_id: "other", page_index: 7 }, { ...node, page_index: 35, deleted_at: "yesterday" },
  ]);
  expect(pages.map(item => item.pageIndex)).toEqual([1_000_001, 1_000_002, 1, 2]);
  expect(pages[0]).toMatchObject({ sourcePageIndex: 1, rotation: 90 });
  expect(pages[1]).toMatchObject({ blank: true, aspect: 612 / 792 });
  expect(displayPages({ floors, order: [{ ...ref, hidden: true }] }, "f", 1, [node])).toEqual([]);
});

it.each([0, 90, 180, 270])("inverts focus, drawing and drag travel on a %i degree sheet", rotation => {
  const frame = turnedFrame(400, 250, rotation);
  const source = turnPoint(0.33, 0.71, 360 - rotation);
  const display = turnPoint(source.x, source.y, rotation);
  expect(display.x).toBeCloseTo(0.33);
  expect(display.y).toBeCloseTo(0.71);
  const delta = unturnTravel(30, -15, rotation);
  const target = turnPoint(source.x + delta.dx / frame.width, source.y + delta.dy / frame.height, rotation);
  expect((target.x - display.x) * 400).toBeCloseTo(30);
  expect((target.y - display.y) * 250).toBeCloseTo(-15);
  expect(frame.width + frame.left * 2).toBe(400);
  expect(frame.height + frame.top * 2).toBe(250);
});

it("ignores old hidden pages and stale copies after an asset replacement", () => {
  const order = readOrder([
    { ...ref, assetId: "old", hidden: true },
    { ...ref, assetId: "old", pageIndex: 1_000_003, sourcePageIndex: 0 },
  ]);
  const nodes = [{ ...node, page_index: 1_000_003 }];
  expect(displayPages({ floors, order }, "f", 2, nodes)).toEqual([{ pageIndex: 0 }, { pageIndex: 1 }]);
  expect(naturalIndices(1_000_004, [])).toEqual([0]);
});
