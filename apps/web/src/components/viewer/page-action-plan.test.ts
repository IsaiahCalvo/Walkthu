import { describe, expect, it } from "vitest";
import { planPageAction, type EditablePageReference } from "./page-action-plan";
const pages: EditablePageReference[] = [0, 1, 2].map((pageIndex) => ({
  floorId: "f",
  assetId: "a",
  pageIndex,
}));
const plan = (action: string, keys = ["f:0"], extra = {}) =>
  planPageAction({ order: pages, keys, action, revision: 4, ...extra })!;
describe("Survey page operations with stable annotation identities", () => {
  it("duplicates each selected page immediately after its source as one change", () => {
    const result = plan("duplicate", ["f:0", "f:2"]);
    expect(result.order.map((p) => p.sourcePageIndex ?? p.pageIndex)).toEqual([
      0, 0, 1, 2, 2,
    ]);
    expect(result.copies.map((p) => p.sourcePageIndex)).toEqual([0, 2]);
    expect(result.selection).toHaveLength(2);
    expect(new Set(result.order.map((p) => p.pageIndex)).size).toBe(5);
  });
  it("pastes copies together in document order and leaves their sources in place", () => {
    const result = plan("pasteBelow", ["f:2", "f:0"], { anchor: "f:1" });
    expect(result.order.map((p) => p.sourcePageIndex ?? p.pageIndex)).toEqual([
      0, 1, 0, 2, 2,
    ]);
    expect(result.copies.map((p) => p.sourcePageIndex)).toEqual([0, 2]);
  });
  it("sizes a blank from the page above the insertion point, or the first page at the top", () => {
    const above = plan("insertAbove", ["f:2"]);
    expect(above.order[2]).toMatchObject({ blank: true, sourcePageIndex: 1 });
    expect(above.copies).toEqual([]);
    expect(plan("insertAbove").order[0]).toMatchObject({
      blank: true,
      sourcePageIndex: 0,
    });
  });
  it("preserves hidden pages, source metadata and annotation coordinates through transforms", () => {
    const order = [
      { ...pages[0], mirrorH: true as const },
      pages[1],
      { ...pages[2], hidden: true as const },
    ];
    const turned = plan("rotateRight", ["f:0"], { order });
    expect(turned.order[0]).toMatchObject({
      rotation: 90,
      mirrorH: true,
      pageIndex: 0,
    });
    expect(turned.order[2]).toMatchObject({ hidden: true });
    const reset = plan("reset", ["f:0"], { order: turned.order });
    expect(reset.order[0].rotation).toBe(90);
    expect(reset.order[0].mirrorH).toBeUndefined();
  });
  it("does not reuse a virtual identity after undo followed by a new operation", () => {
    const first = plan("duplicate");
    const second = plan("duplicate", ["f:0"], { revision: 6 });
    expect(first.selection[0]).not.toBe(second.selection[0]);
  });
  it("keeps one page and prevents overflowing page identities", () => {
    expect(
      planPageAction({
        order: pages,
        keys: ["f:0", "f:1", "f:2"],
        action: "delete",
        revision: 0,
      }),
    ).toBeNull();
    expect(() => plan("duplicate", ["f:0"], { revision: 2_000_000 })).toThrow(
      "page limit",
    );
  });
});
