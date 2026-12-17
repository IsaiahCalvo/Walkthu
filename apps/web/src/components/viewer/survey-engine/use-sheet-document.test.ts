import { describe, expect, it } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import { sheetPageSpecs } from "./use-sheet-document";

function floor(id: string, format: string): FloorRecord {
  return {
    id,
    name: id,
    level_index: 0,
    active_asset_id: `${id}-asset`,
    floor_assets: [
      {
        id: `${id}-asset`,
        kind: "floorplan",
        format,
        storage_path: `${id}.${format}`,
        original_filename: `${id}.${format}`,
        width: 800,
        height: 600,
        signedUrl: `https://files/${id}`,
      },
    ],
  };
}

describe("the pages the engine shows", () => {
  it("follow the page layout's visible keys, with turns, copies, blanks and photos", () => {
    const specs = sheetPageSpecs({
      visibleKeys: ["b:0", "a:1", "a:0", "a:1000001", "a:1000002", "gone:0"],
      floors: [floor("a", "pdf"), floor("b", "jpeg")],
      rotations: { "a:1": 90 },
      addedPages: [
        { floorId: "a", assetId: "a-asset", pageIndex: 1000001, sourcePageIndex: 0, blank: false },
        { floorId: "a", assetId: "a-asset", pageIndex: 1000002, sourcePageIndex: 1, blank: true, widthPt: 612, heightPt: 792 },
      ],
    });
    expect(specs).toEqual([
      { key: "b:0", kind: "image", floorId: "b", turn: 0 },
      { key: "a:1", kind: "pdf", floorId: "a", sourcePageIndex: 1, turn: 90 },
      { key: "a:0", kind: "pdf", floorId: "a", sourcePageIndex: 0, turn: 0 },
      { key: "a:1000001", kind: "pdf", floorId: "a", sourcePageIndex: 0, turn: 0 },
      { key: "a:1000002", kind: "blank", floorId: "a", widthPt: 612, heightPt: 792, sourcePageIndex: 1, turn: 0 },
    ]);
  });
});
