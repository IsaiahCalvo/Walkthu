import JSZip from "jszip";
import { PDFDocument, degrees } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { PageOrderReference } from "@/lib/page-order";
import { writeWalkPackageZip, type WalkPackageZipInput } from "./walk-package-zip";

// A 1x1 PNG.
const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);
const ASSET_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

async function twoPagePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([1224, 792]);
  const second = doc.addPage([792, 612]);
  second.setRotation(degrees(90));
  return doc.save();
}

async function input(overrides: Partial<WalkPackageZipInput> = {}): Promise<WalkPackageZipInput> {
  const files: Record<string, Uint8Array> = {
    "w/a.pdf": await twoPagePdf(),
    "w/b.png": PNG,
    "w/c.heic": new Uint8Array([1, 2, 3]),
  };
  return {
    walk: { id: "walk-1", name: "Collier NYC" },
    floors: [
      { id: "f2", name: "Roof", level_index: 2, active_asset_id: "c", floor_assets: [{ id: "c", format: "heic", storage_path: "w/c.heic", width: 400, height: 300 }] },
      { id: "f1", name: "Level 1", level_index: 0, active_asset_id: ASSET_A, floor_assets: [
        { id: "old", format: "pdf", storage_path: "w/old.pdf", width: null, height: null },
        { id: ASSET_A, format: "pdf", storage_path: "w/a.pdf", width: null, height: null },
      ] },
      { id: "f3", name: "Site", level_index: 1, active_asset_id: "b", floor_assets: [{ id: "b", format: "png", storage_path: "w/b.png", width: 1, height: 1 }] },
      { id: "f4", name: "Empty", level_index: 3, active_asset_id: null, floor_assets: [] },
    ],
    pageOrder: null,
    nodes: [
      { id: "n1", floorId: "f1", nodeTypeId: "cam", title: "C-1", pageIndex: 1, xPct: 0.1, yPct: 0.2, suiteDeviceId: "s1" },
      { id: "n2", floorId: "f3", nodeTypeId: "cam", title: "C-2", pageIndex: 0, xPct: 0.5, yPct: 0.5, suiteDeviceId: "s2" },
    ],
    categories: [{ id: "cam", name: "Camera" }],
    pageLocations: [],
    download: async (path) => files[path] ?? null,
    exportedAt: "2026-11-17T12:00:00.000Z",
    ...overrides,
  };
}

async function open(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const pkg = JSON.parse(await zip.file("package.json")!.async("string"));
  const library = JSON.parse(await zip.file("library.json")!.async("string"));
  return { zip, pkg, library };
}

describe("writeWalkPackageZip", () => {
  it("writes package.json, library.json and one file a page, floors in level order", async () => {
    const { zip, pkg, library } = await open((await writeWalkPackageZip(await input())).bytes);
    expect(Object.keys(zip.files).sort()).toEqual([
      "library.json", "package.json", "pages/P01.pdf", "pages/P02.pdf", "pages/P03.pdf", "pages/P04.heic",
    ]);
    expect(pkg.pages.map((p: { title: string; widthPt: number; heightPt: number }) => [p.title, p.widthPt, p.heightPt])).toEqual([
      ["Level 1, page 1", 1224, 792],
      ["Level 1, page 2", 792, 612],
      ["Site", 1, 1],
      ["Roof", 400, 300],
    ]);
    expect(pkg.items.map((i: { tag: string; pageId: string }) => [i.tag, i.pageId])).toEqual([["C-1", "P02"], ["C-2", "P03"]]);
    expect(library).toEqual([{ entryId: "walkthru-category:Camera", kind: "category", name: "Camera", scope: "mine" }]);
    // Each page file is one page, and keeps the PDF's own turn.
    const second = await PDFDocument.load(await zip.file("pages/P02.pdf")!.async("uint8array"));
    expect(second.getPageCount()).toBe(1);
    expect(second.getPage(0).getRotation().angle).toBe(90);
    expect(pkg.notes).toEqual([
      'P03 ("Site") is a PNG picture, not a PDF. It is saved here as a one-page PDF the size of the picture (one pixel to one point).',
      'P04 ("Roof") is a HEIC picture, not a PDF. It is saved as it is: pages/P04.heic.',
    ]);
  });

  it("follows the page order: moved, deleted, turned, copied and blank pages", async () => {
    const order: PageOrderReference[] = [
      { floorId: "f1", assetId: ASSET_A, pageIndex: 1_000_002, sourcePageIndex: 0, blank: true, widthPt: 612, heightPt: 792 },
      { floorId: "f1", assetId: ASSET_A, pageIndex: 1, rotation: 90 },
      { floorId: "f1", assetId: ASSET_A, pageIndex: 1_000_001, sourcePageIndex: 0 },
      { floorId: "f1", assetId: ASSET_A, pageIndex: 0, hidden: true },
    ];
    const nodes = [
      { id: "n1", floorId: "f1", nodeTypeId: "cam", title: "On copy", pageIndex: 1_000_001, xPct: 0.1, yPct: 0.2 },
      { id: "n2", floorId: "f1", nodeTypeId: "cam", title: "On deleted", pageIndex: 0, xPct: 0.5, yPct: 0.5 },
    ];
    const result = await writeWalkPackageZip(await input({ pageOrder: order, nodes }));
    const { zip, pkg } = await open(result.bytes);
    expect(pkg.pages.slice(0, 3).map((p: { title: string; widthPt: number; source: { nativeId: string } }) => [p.source.nativeId, p.widthPt])).toEqual([
      ["f1:1000002", 612],
      ["f1:1", 792],
      ["f1:1000001", 1224],
    ]);
    expect(pkg.items).toEqual([expect.objectContaining({ tag: "On copy", pageId: "P03", suiteId: "n1" })]);
    expect(result.left).toEqual({ plainNodes: 0, noPage: 1 });
    const turned = await PDFDocument.load(await zip.file("pages/P02.pdf")!.async("uint8array"));
    expect(turned.getPage(0).getRotation().angle).toBe(180);
  });

  it("writes a mark on a page with its own /Rotate as Plot and Survey read it (KAL-1005)", async () => {
    // A mark is saved on the page as it shows; Plot and Survey turn every spot by the file page's /Rotate.
    const asShown = [{ xPct: 0.0746, yPct: 0.6583 }, { xPct: 0.1564, yPct: 0.7442 }];
    const mark = (id: string, page_index: number) => ({
      id, floor_id: "f1", page_index, created_at: "2026-12-25T12:00:00Z", deleted_at: null,
      stroke: { points: asShown, geometry: { type: "centerline" as const, segments: [asShown] }, color: "#ff0000", opacity: 1, widthPx: 2, shape: { kind: "line" as const } },
    });
    const shown = (p: { x: number; y: number }, turn: number) =>
      turn === 90 ? [1 - p.y, p.x] : turn === 180 ? [1 - p.x, 1 - p.y] : turn === 270 ? [p.y, 1 - p.x] : [p.x, p.y];
    const read = async (pageOrder: PageOrderReference[] | null) =>
      open((await writeWalkPackageZip(await input({ pageOrder, marks: [mark("flat", 0), mark("turned", 1)] }))).bytes);
    const { pkg } = await read(null);
    const spots = (id: string) => pkg.annotations.find((a: { id: string }) => a.id === id).points as { x: number; y: number }[];
    expect(spots("flat")).toEqual([{ x: 0.0746, y: 0.6583 }, { x: 0.1564, y: 0.7442 }]);
    expect(spots("turned")).toEqual([{ x: 0.6583, y: 0.9254 }, { x: 0.7442, y: 0.8436 }]);
    for (const [index, point] of spots("turned").entries()) {
      const [x, y] = shown(point, 90);
      expect(x).toBeCloseTo(asShown[index]!.xPct, 6);
      expect(y).toBeCloseTo(asShown[index]!.yPct, 6);
    }
    // The walk's own turn of a page is in the page file's /Rotate, so it does not change the spots.
    const order: PageOrderReference[] = [
      { floorId: "f1", assetId: ASSET_A, pageIndex: 0 },
      { floorId: "f1", assetId: ASSET_A, pageIndex: 1, rotation: 90 },
    ];
    expect((await read(order)).pkg.annotations).toEqual(pkg.annotations);
  });

  it("still writes the package when a drawing can't be read", async () => {
    const { pkg } = await open((await writeWalkPackageZip(await input({ download: async () => null }))).bytes);
    expect(pkg.pages).toEqual([]);
    expect(pkg.notes).toContain('The drawing for "Level 1" could not be read, so its pages are left out.');
  });

  it("names a renamed walk's pages after the walk when it has one plan (#376)", async () => {
    const one = (await input()).floors.filter((floor) => floor.id === "f1")
      .map((floor) => ({ ...floor, name: "Collier-NYC-plan" }));
    const { pkg } = await open((await writeWalkPackageZip(await input({
      walk: { id: "walk-1", name: "Collier NYC lobby" },
      floors: one,
      nodes: [],
    }))).bytes);
    expect(pkg.pages.map((p: { title: string }) => p.title)).toEqual(["Collier NYC lobby, page 1", "Collier NYC lobby, page 2"]);
  });
});
