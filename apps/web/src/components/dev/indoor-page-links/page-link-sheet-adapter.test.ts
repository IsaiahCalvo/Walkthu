import { expect, it } from "vitest";
import { deriveSheetEntries } from "@/components/viewer/floor-rail-model";
import type { FloorRecord } from "@/lib/walkthroughs";
import { linkPagesFromSheets } from "./page-link-sheet-adapter";

it("adapts real sheet identities without treating a multi-page upload as one physical floor", () => {
  const floor: FloorRecord = {
    id: "uploaded-building",
    name: "Entire building.pdf",
    level_index: 0,
    active_asset_id: "pdf-v1",
    floor_assets: [
      {
        id: "pdf-v1",
        kind: "source",
        format: "pdf",
        storage_path: "fixture",
        original_filename: "fixture.pdf",
        width: null,
        height: null,
      },
    ],
  };
  const sheets = deriveSheetEntries([floor], [], { [floor.id]: 3 });
  const pages = linkPagesFromSheets(
    sheets,
    { [floor.id]: "pdf-v1" },
    {
      "uploaded-building:0": { id: "level-1", label: "Level 1" },
      "uploaded-building:1": { id: "level-2", label: "Level 2" },
    },
  );
  expect(
    pages.map((p) => [p.key, p.pageIndex, p.assetId, p.physicalFloorId]),
  ).toEqual([
    ["uploaded-building:0", 0, "pdf-v1", "level-1"],
    ["uploaded-building:1", 1, "pdf-v1", "level-2"],
    ["uploaded-building:2", 2, "pdf-v1", null],
  ]);
  expect(linkPagesFromSheets(sheets, {})).toEqual([]);
});
