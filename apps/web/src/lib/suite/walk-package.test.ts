import { makeStroke } from "../../../../mobile/src/features/capture/marks";
import { normalizeAnnotationStroke } from "../annotation-mutation";
import { describe, expect, it } from "vitest";
import {
  buildWalkPackage,
  namedByFirst,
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
  it("exports native mark strokes using the web save and package contracts", () => {
    const points = [{ xPct: 0.2, yPct: 0.3 }, { xPct: 0.6, yPct: 0.8 }];
    const created_at = "2026-11-17T12:00:00Z";
    const rows = (["pen", "line", "arrow", "callout"] as const).map((shape) => {
      const stroke = normalizeAnnotationStroke(makeStroke(shape, points, "Check this"));
      if (!stroke.ok) throw new Error(`Invalid native ${shape} stroke`);
      return { id: shape, floor_id: "f1", page_index: 0, created_at, deleted_at: null, stroke: stroke.value };
    });
    const { package: pkg } = buildWalkPackage(sampleWalk({
      marks: [...rows, { ...rows[0]!, id: "erased", deleted_at: created_at }],
    }));
    expect(pkg.annotations.map(({ shape }) => shape)).toEqual(["pen", "line", "arrow", "callout"]);
    expect(pkg.annotations[2]).toMatchObject({
      id: "arrow", pageId: "P01", color: "#ff0000", points: [{ x: 0.2, y: 0.3 }, { x: 0.6, y: 0.8 }],
    });
    expect(pkg.annotations[3]).toMatchObject({ id: "callout", text: "Check this" });
  });

  it("maps saved shapes and callout leaders to Plot markup on the matching page", () => {
    const points = [{ xPct: 0.2, yPct: 0.3 }, { xPct: 0.6, yPct: 0.8 }];
    const leader = [{ xPct: 0.1, yPct: 0.9 }, { xPct: 0.15, yPct: 0.5 }, points[0]!];
    const base = { floor_id: "f2", page_index: 0, created_at: "2026-11-17T12:00:00Z", deleted_at: null };
    const stroke = {
      points, geometry: { type: "centerline" as const, segments: [points, leader] },
      color: "#123456", opacity: 1, widthPx: 2,
    };
    const shapes = ["line", "arrow", "polyline", "rect", "ellipse"] as const;
    const input = sampleWalk({ marks: [
      ...shapes.map((kind) => ({ ...base, id: kind, stroke: { ...stroke, shape: { kind } } })),
      { ...base, id: "cloud", stroke: { ...stroke, shape: { kind: "rect" }, lineStyle: "cloud" } },
      { ...base, id: "callout", stroke: { ...stroke, text: { kind: "callout", value: "Move device", fontSizePx: 16 } } },
      { ...base, id: "deleted", deleted_at: base.created_at, stroke },
      { ...base, id: "hidden-page", page_index: 99, stroke },
    ] });
    const marks = buildWalkPackage(input).package.annotations;
    expect(marks.map(({ id, pageId, shape }) => [id, pageId, shape])).toEqual([
      ...shapes.map((kind) => [kind, "P03", kind === "rect" ? "rectangle" : kind]),
      ["cloud", "P03", "cloud"],
      ["callout", "P03", "callout"],
    ]);
    expect(marks[0]?.points).toEqual([{ x: 0.2, y: 0.3 }, { x: 0.6, y: 0.8 }]);
    expect(marks.at(-1)).toMatchObject({
      kind: "markup", text: "Move device", color: "#123456", createdAt: base.created_at,
      points: [{ x: 0.1, y: 0.9 }, { x: 0.15, y: 0.5 }, { x: 0.2, y: 0.3 }],
    });
  });

  it("says where the words sit in their box, a callout's top too", () => {
    const points = [{ xPct: 0.2, yPct: 0.3 }, { xPct: 0.6, yPct: 0.3 }, { xPct: 0.6, yPct: 0.8 }, { xPct: 0.2, yPct: 0.8 }, { xPct: 0.2, yPct: 0.3 }];
    const base = { floor_id: "f1", page_index: 0, created_at: "2026-11-17T12:00:00Z", deleted_at: null };
    const spots = (kind: "text" | "callout") => (["top", "middle", "bottom", undefined] as const).map((verticalAlign, index) => ({
      ...base,
      id: `${kind}${index}`,
      stroke: {
        points, geometry: { type: "centerline" as const, segments: [points] }, color: "#123456", opacity: 1, widthPx: 1,
        text: { kind, value: "Hi", fontSizePx: 16, ...(verticalAlign ? { format: { verticalAlign } } : {}) },
      },
    }));
    const { annotations } = buildWalkPackage(sampleWalk({ marks: [...spots("text"), ...spots("callout")] })).package;
    expect(annotations.map((mark) => (mark as { style?: { valign?: string } }).style?.valign)).toEqual([
      "top", "middle", "bottom", undefined, "top", "middle", "bottom", "top",
    ]);
  });

  it("says what each measurement reads, at the size of the page as it shows (KAL-1000)", () => {
    const scale = { ptPerUnit: 18, unit: "ft" as const, label: "1/4\" = 1'-0\"" };
    const line = (points: { xPct: number; yPct: number }[]) => ({ points, geometry: { type: "centerline" as const, segments: [points] }, color: "#ff0000", opacity: 1, widthPx: 2 });
    const across = [{ xPct: 0.25, yPct: 0.5 }, { xPct: 0.75, yPct: 0.5 }];
    const square = [{ xPct: 0.25, yPct: 0.25 }, { xPct: 0.75, yPct: 0.25 }, { xPct: 0.75, yPct: 0.75 }, { xPct: 0.25, yPct: 0.75 }, { xPct: 0.25, yPct: 0.25 }];
    const base = { floor_id: "f1", page_index: 0, created_at: "2026-11-17T12:00:00Z", deleted_at: null };
    const read = (rotationDeg: number) => {
      const input = sampleWalk({ marks: [
        { ...base, id: "length", stroke: { ...line(across), shape: { kind: "line" }, measure: { kind: "length", scale } } },
        { ...base, id: "area", stroke: { ...line(square), shape: { kind: "polygon" }, measure: { kind: "area", scale } } },
        { ...base, id: "plain", stroke: { ...line(across), shape: { kind: "line" } } },
      ] });
      const pages = input.pages.map((page) => (page.floorId === "f1" && page.pageIndex === 0 ? { ...page, widthPt: 576, heightPt: 288, rotationDeg } : page));
      return buildWalkPackage({ ...input, pages }).package.annotations.map((mark) => (mark as { reading?: string }).reading);
    };
    expect(read(0)).toEqual(["16' 0\"", "128.00 sq ft", undefined]);
    expect(read(90)).toEqual(["8' 0\"", "128.00 sq ft", undefined]);
  });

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
    expect(left).toEqual({ plainNodes: 2, noPage: 1, covered: 0 });
  });

  it("sends a node named as an IT closet, with no Category, as a closet on its page", () => {
    const node = { floorId: "f2", nodeTypeId: null, pageIndex: 1, xPct: 0.4, yPct: 1.3 };
    const walk = sampleWalk();
    const { package: pkg, left } = buildWalkPackage({ ...walk, nodes: [
      ...walk.nodes,
      { ...node, id: "idf", title: " IDF 2 ", location: "Room 210" },
      { ...node, id: "mdf", floorId: "f1", pageIndex: 0, title: "MDF" },
      { ...node, id: "typed", nodeTypeId: "cam", title: "MDF" },
      { ...node, id: "lost", pageIndex: 9, title: "IDF 3" },
    ] });
    expect(pkg.closets).toEqual([
      { closetId: "idf", name: "IDF 2", pageId: "P02", position: { x: 0.4, y: 1 }, location: "Room 210" },
      { closetId: "mdf", name: "MDF", pageId: "P01", position: { x: 0.4, y: 1 } },
    ]);
    // One with a Category is an item, as before. One on a page that is gone stays.
    expect(pkg.items.map((item) => item.source.nativeId)).toContain("typed");
    expect(left.plainNodes).toBe(3);
    expect(buildWalkPackage(walk).package).not.toHaveProperty("closets");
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

  it("gives a duplicated-page node its own suiteId when two nodes share suiteDeviceId", () => {
    const sharedSuiteId = "20b8e348-935e-4385-a408-0eb10d897777";
    const { package: pkg } = buildWalkPackage(
      sampleWalk({
        pages: [
          { floorId: "f1", floorName: "Level 1", pageIndex: 0, widthPt: 2592, heightPt: 1728, fileExtension: "pdf" },
          { floorId: "f1", floorName: "Level 1", pageIndex: 1000001, widthPt: 2592, heightPt: 1728, fileExtension: "pdf" },
        ],
        nodes: [
          // Copied page node listed first (just as Plot #578 observed).
          {
            id: "7903aa0e-0000-4000-8000-000000000002",
            floorId: "f1",
            nodeTypeId: "door",
            title: "Numbat Door",
            pageIndex: 1000001,
            xPct: 0.3,
            yPct: 0.4,
            suiteDeviceId: sharedSuiteId,
          },
          // Original page-1 node listed second, with Building / Wing / Floor.
          {
            id: "e04f6743-0000-4000-8000-000000000001",
            floorId: "f1",
            nodeTypeId: "door",
            title: "Numbat Door",
            pageIndex: 0,
            xPct: 0.3,
            yPct: 0.4,
            suiteDeviceId: sharedSuiteId,
            building: "Pass80 Hall",
            wing: "East",
            floorLabel: "1",
          },
        ],
      }),
    );

    expect(pkg.items).toHaveLength(2);
    const byNativeId = new Map(pkg.items.map((item) => [item.source.nativeId, item]));
    const original = byNativeId.get("e04f6743-0000-4000-8000-000000000001")!;
    const copy = byNativeId.get("7903aa0e-0000-4000-8000-000000000002")!;
    expect(original.suiteId).toBe(sharedSuiteId);
    expect(original.building).toBe("Pass80 Hall");
    expect(copy.suiteId).toBe("7903aa0e-0000-4000-8000-000000000002");
    expect(copy.suiteId).not.toBe(original.suiteId);
  });

  it("names the copied devices of a duplicated walk as the first walk did (KAL-1055)", () => {
    const device = (id: string, more = {}) => ({ id, floorId: "f1", nodeTypeId: "door", title: "Door", pageIndex: 0, xPct: 0.3, yPct: 0.4, suiteDeviceId: "node-m", ...more });
    const named = (nodes: ReturnType<typeof device>[]) =>
      Object.fromEntries(buildWalkPackage(sampleWalk({ nodes })).package.items.map((item) => [item.source.nativeId, item.suiteId]));
    // The device and two copies of it, all with the device's shared id.
    expect(named([device("node-a"), device("node-m"), device("node-z")])).toEqual({ "node-a": "node-a", "node-m": "node-m", "node-z": "node-z" });
    // The duplicate has new ids in another order, and one more copy made on the second visit.
    expect(named([
      device("dup-1", { copiedFrom: "node-z" }), device("dup-2", { copiedFrom: "node-a" }), device("dup-3", { copiedFrom: "node-m" }), device("dup-0"),
    ])).toEqual({ "dup-1": "node-z", "dup-2": "node-a", "dup-3": "node-m", "dup-0": "dup-0" });
    // No node has the shared id as its own: the one made first keeps it, not a copy made later with a lower id.
    expect(named([
      device("node-b", { suiteDeviceId: "shared", createdAt: "2026-12-30T08:00:00.12+00:00" }), device("node-a", { suiteDeviceId: "shared", createdAt: "2026-12-30T08:00:00.120001+00:00" }),
    ])).toEqual({ "node-b": "shared", "node-a": "node-a" });
    // Two with the same first one: the name goes to one of them.
    expect(new Set(Object.values(named([
      device("dup-1", { copiedFrom: "node-a" }), device("dup-2", { copiedFrom: "node-a" }), device("dup-3", { copiedFrom: "node-m" }),
    ])))).toEqual(new Set(["node-a", "dup-2", "node-m"]));
  });

  it("never gives a copy the name of a device that stayed behind (KAL-1055)", () => {
    const device = (id: string, more = {}) => ({ id, floorId: "f1", nodeTypeId: "door", title: "Door", pageIndex: 0, xPct: 0.3, yPct: 0.4, suiteDeviceId: "node-m", createdAt: "2026-12-30T08:00:05+00:00", ...more });
    const gone = (id: string, more = {}) => ({ id, suiteDeviceId: "node-m", createdAt: "2026-12-30T08:00:00+00:00", deletedAt: "2026-12-30T09:00:00+00:00", ...more });
    const named = (nodes: ReturnType<typeof device>[], goneNodes: ReturnType<typeof gone>[] = []) =>
      Object.fromEntries(buildWalkPackage(sampleWalk({ nodes, goneNodes })).package.items.map((item) => [item.source.nativeId, item.suiteId]));
    // The device was deleted; its copy keeps its own name.
    expect(named([device("node-a")], [gone("node-m")])).toEqual({ "node-a": "node-a" });
    // So does the copy of a device that came with a job, whose shared id is no node's own.
    expect(named([device("node-a", { suiteDeviceId: "plot-1" })], [gone("node-0", { suiteDeviceId: "plot-1" })])).toEqual({ "node-a": "node-a" });
    // In a duplicated walk, by the first walk's names.
    expect(named([device("dup-1", { copiedFrom: "node-a" })], [gone("dup-2", { copiedFrom: "node-m" })])).toEqual({ "dup-1": "node-a" });
    // The device sits on a page that does not travel.
    expect(named([device("node-a"), device("node-m", { pageIndex: 7 })])).toEqual({ "node-a": "node-a" });
    // Cut and pasted, it is the same device.
    expect(named([device("node-z", { createdAt: "2026-12-30T09:00:01+00:00" })], [gone("node-m")])).toEqual({ "node-z": "node-m" });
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

describe("the walk note in the job file (KAL-960)", () => {
  it("carries the walk's own note on the job", () => {
    const built = buildWalkPackage(sampleWalk({ walk: { id: "walk-1", name: "Collier NYC", note: "  Scope: every door.  " } }));
    expect(built.package.job.note).toBe("Scope: every door.");
  });

  it("leaves note off when the walk has none", () => {
    expect("note" in buildWalkPackage(sampleWalk()).package.job).toBe(false);
    expect("note" in buildWalkPackage(sampleWalk({ walk: { id: "walk-1", name: "Collier NYC", note: " " } })).package.job).toBe(false);
  });
});


describe("the marks of a duplicated walk (KAL-1055)", () => {
  it("go by the first walk's ids, and a second one of a mark by its own", () => {
    expect(namedByFirst([{ id: "a", copied_from: "first" }, { id: "b", copied_from: "first" }, { id: "c", copied_from: null }, { id: "d" }]))
      .toEqual([{ id: "first" }, { id: "b" }, { id: "c" }, { id: "d" }]);
  });
});
