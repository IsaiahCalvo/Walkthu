import { describe, expect, it } from "vitest";
import type { BridgePage } from "@walkthrough/shared";
import {
  annotationsByPage,
  nodeRecord,
  nodeTypeRecord,
  phoneAddedPages,
  phoneFloorRecord,
  phonePageCounts,
  phonePageInfos,
  phoneSheetSpecs,
} from "./phone-plan-model";

const ADDED = 1_000_001;

const pages: BridgePage[] = [
  { key: "f:0", kind: "pdf", floorId: "f", pageIndex: 0, sourcePageIndex: 0 },
  { key: "f:1", kind: "pdf", floorId: "f", pageIndex: 1, sourcePageIndex: 1, turn: 90 },
  { key: `f:${ADDED}`, kind: "pdf", floorId: "f", pageIndex: ADDED, sourcePageIndex: 0 },
  { key: `f:${ADDED + 1}`, kind: "blank", floorId: "f", pageIndex: ADDED + 1, widthPt: 300, heightPt: 400 },
  { key: "f:7", kind: "pdf", floorId: "f", pageIndex: 7, sourcePageIndex: 7 },
];

describe("phone plan model", () => {
  it("lays out the floor's pages, dropping file pages the PDF doesn't have", () => {
    const specs = phoneSheetSpecs(pages, 3);
    expect(specs.map((spec) => spec.key)).toEqual(["f:0", "f:1", `f:${ADDED}`, `f:${ADDED + 1}`]);
    expect(specs[1]).toMatchObject({ kind: "pdf", turn: 90 });
    expect(specs[3]).toMatchObject({ kind: "blank", widthPt: 300, heightPt: 400 });
    // Before the PDF is open nothing is dropped; a key twice is one page.
    expect(phoneSheetSpecs([...pages, pages[0]!], null)).toHaveLength(5);
  });

  it("names a copy's source page and counts only the file's own pages", () => {
    const infos = phonePageInfos(phoneSheetSpecs(pages, 9), pages, "asset-1");
    expect(infos.get(`f:${ADDED}`)).toMatchObject({ copyOf: 0, blank: false, assetId: "asset-1" });
    expect(infos.get("f:1")).toMatchObject({ copyOf: null, pageIndex: 1 });
    expect(infos.get(`f:${ADDED + 1}`)).toMatchObject({ blank: true });
    expect(phonePageCounts(pages)).toEqual({ f: 8 });
    expect(phoneAddedPages(pages, "asset-1")).toEqual([
      { floorId: "f", assetId: "asset-1", pageIndex: ADDED, sourcePageIndex: 0, blank: false },
      { floorId: "f", assetId: "asset-1", pageIndex: ADDED + 1, sourcePageIndex: 0, blank: true, widthPt: 300, heightPt: 400 },
    ]);
  });

  it("shows a photo floor as one picture page", () => {
    const photo: BridgePage[] = [{ key: "p:0", kind: "image", floorId: "p", pageIndex: 0 }];
    expect(phoneSheetSpecs(photo, null)).toEqual([{ key: "p:0", kind: "image", floorId: "p", turn: 0 }]);
    const floor = phoneFloorRecord({ floorId: "p", pages: photo, source: { imageUrl: "file:///p.jpg", assetId: "a" } });
    expect(floor.floor_assets[0]).toMatchObject({ id: "a", format: "jpg", signedUrl: "file:///p.jpg" });
  });

  it("maps native's Nodes, Categories and marks to the web's records", () => {
    expect(
      nodeRecord({ id: "n", floorId: "f", pageIndex: 2, xPct: 0.1, yPct: 0.2, title: "C-1", nodeTypeId: null, updatedAt: "t" }),
    ).toMatchObject({ id: "n", floor_id: "f", pageIndex: 2, xPct: 0.1, yPct: 0.2, title: "C-1", updated_at: "t" });
    expect(
      nodeTypeRecord({
        id: "c",
        name: "Camera",
        templateId: "t",
        color: "#fff",
        fillColor: null,
        textColor: null,
        glyph: "C",
        iconUrl: null,
        iconMode: null,
        iconOffsetX: null,
        iconOffsetY: null,
        iconScale: null,
      }),
    ).toMatchObject({ id: "c", name: "Camera", template_id: "t", color: "#fff", glyph: "C", icon_storage_path: null });
    const byPage = annotationsByPage("w", [
      { id: "m1", floorId: "f", pageIndex: 0, kind: "pen", stroke: { points: [] }, revision: 2, updatedAt: "t" },
      { id: "m2", floorId: "f", pageIndex: 0, kind: "pen", stroke: null, revision: 1, updatedAt: "t" },
    ]);
    expect(byPage["f:0"]).toEqual([
      { id: "m1", walkthrough_id: "w", floor_id: "f", pageIndex: 0, kind: "pen", stroke: { points: [] }, revision: 2, updated_at: "t" },
    ]);
  });
});
