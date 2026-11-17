import { describe, expect, it } from "vitest";
import {
  buildWalkPackage,
  walkPackageFileName,
  walkPageId,
  type WalkPackageInput,
} from "./walk-package";

function sampleWalk(overrides: Partial<WalkPackageInput> = {}): WalkPackageInput {
  return {
    walk: { id: "walk-1", name: "Collier NYC", address: " 12 Main St " },
    pages: [
      { floorId: "f1", floorName: "Level 1", pageIndex: 0, widthPt: 2592, heightPt: 1728, fileExtension: "pdf" },
      { floorId: "f2", floorName: "Level 2", pageIndex: 1, widthPt: 1224, heightPt: 792, fileExtension: "pdf" },
      { floorId: "f2", floorName: "Level 2", pageIndex: 0, widthPt: 1224, heightPt: 792, fileExtension: "pdf" },
    ],
    nodes: [
      {
        id: "n1", floorId: "f1", nodeTypeId: "cam", title: " C-1-01 ", pageIndex: 0, xPct: 0.25, yPct: 0.75,
        suiteDeviceId: "suite-1", location: "Lobby",
      },
      {
        id: "n2", floorId: "f2", nodeTypeId: "door", title: "D-2-01", pageIndex: 1, xPct: 1.2, yPct: -0.1,
        suiteDeviceId: null, building: "North", wing: null, floorLabel: "Mezzanine",
      },
      { id: "n3", floorId: "f1", nodeTypeId: null, title: "Note pin", pageIndex: 0, xPct: 0.5, yPct: 0.5 },
      { id: "n4", floorId: "f1", nodeTypeId: "cam", title: "C-1-02", pageIndex: 7, xPct: 0.5, yPct: 0.5 },
      { id: "n5", floorId: "f1", nodeTypeId: "gone", title: "Old", pageIndex: 0, xPct: 0.5, yPct: 0.5 },
    ],
    categories: [
      { id: "cam", name: "Camera", libraryEntryId: "lib-cam" },
      { id: "door", name: "Access Door", libraryEntryId: null },
    ],
    pageLocations: [
      { floorId: "f1", pageIndex: 0, building: "Main", wing: "East", floorLabel: "1" },
      { floorId: "f2", pageIndex: 1, building: "Main", wing: "West", floorLabel: "2" },
    ],
    exportedAt: "2026-11-17T12:00:00.000Z",
    ...overrides,
  };
}

describe("buildWalkPackage", () => {
  it("writes the kalvoe.job v1 header and the job", () => {
    const { package: pkg } = buildWalkPackage(sampleWalk());
    expect(pkg).toMatchObject({
      format: "kalvoe.job",
      version: 1,
      sourceApp: "walkthru",
      exportedAt: "2026-11-17T12:00:00.000Z",
      job: {
        suiteJobId: "walk-1",
        name: "Collier NYC",
        address: "12 Main St",
        source: { app: "walkthru", nativeId: "walk-1" },
      },
      annotations: [],
      media: [],
    });
    expect(pkg).not.toHaveProperty("notes");
  });

  it("lists pages in display order, one file each, with Building, Wing and Floor", () => {
    const { package: pkg } = buildWalkPackage(sampleWalk());
    expect(pkg.pages.map((page) => [page.pageId, page.file, page.title])).toEqual([
      ["P01", "pages/P01.pdf", "Level 1"],
      ["P02", "pages/P02.pdf", "Level 2, page 1"],
      ["P03", "pages/P03.pdf", "Level 2, page 2"],
    ]);
    expect(pkg.pages[0]).toEqual({
      pageId: "P01", file: "pages/P01.pdf", pageIndex: 0, widthPt: 2592, heightPt: 1728,
      building: "Main", wing: "East", floor: "1", title: "Level 1",
      source: { app: "walkthru", nativeId: "f1:0" },
    });
    expect(pkg.pages[2]).not.toHaveProperty("building");
    expect(pkg.pages[2]!.source.nativeId).toBe("f2:0");
  });

  it("sends each node with a Category as an item, and keeps plain nodes home", () => {
    const { package: pkg, left } = buildWalkPackage(sampleWalk());
    expect(pkg.items).toHaveLength(2);
    expect(pkg.items[0]).toEqual({
      suiteId: "suite-1",
      tag: "C-1-01",
      library: { categoryEntryId: "lib-cam", categoryName: "Camera" },
      pageId: "P01",
      position: { x: 0.25, y: 0.75 },
      building: "Main",
      wing: "East",
      floor: "1",
      location: "Lobby",
      mediaIds: [],
      source: { app: "walkthru", nativeId: "n1", version: 1 },
    });
    // A plain node and a node whose Category is gone stay in Walkthru; a node
    // on a deleted page has no page to go on.
    expect(left).toEqual({ plainNodes: 2, noPage: 1 });
  });

  it("lets the node's own place win, clamps the spot and falls back to the node id", () => {
    const item = buildWalkPackage(sampleWalk()).package.items[1]!;
    expect(item).toMatchObject({
      suiteId: "n2",
      library: { categoryName: "Access Door" },
      pageId: "P02",
      position: { x: 1, y: 0 },
      building: "North",
      wing: "West",
      floor: "Mezzanine",
    });
    expect(item.library).not.toHaveProperty("categoryEntryId");
    expect(item).not.toHaveProperty("location");
  });

  it("writes the library the items name, once each", () => {
    const { library } = buildWalkPackage(sampleWalk());
    expect(library).toEqual([
      { entryId: "lib-cam", kind: "category", name: "Camera", scope: "mine" },
      { entryId: "walkthru-category:Access Door", kind: "category", name: "Access Door", scope: "mine" },
    ]);
  });

  it("keeps notes about the file", () => {
    const { package: pkg } = buildWalkPackage(sampleWalk({ notes: [" P02 is a picture. ", ""] }));
    expect(pkg.notes).toEqual(["P02 is a picture."]);
  });
});

describe("walk package names", () => {
  it("numbers pages wide enough for the walk", () => {
    expect(walkPageId(0, 3)).toBe("P01");
    expect(walkPageId(99, 120)).toBe("P100");
    expect(walkPageId(4, 120)).toBe("P005");
  });

  it("makes a safe file name", () => {
    expect(walkPackageFileName("Collier NYC")).toBe("Collier NYC.kvjob");
    expect(walkPackageFileName('A/B: "C"?.')).toBe("A B C.kvjob");
    expect(walkPackageFileName("   ")).toBe("Walkthrough.kvjob");
  });
});
