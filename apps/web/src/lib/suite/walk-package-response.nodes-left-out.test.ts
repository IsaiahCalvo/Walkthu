import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { expect, it, vi } from "vitest";
import { parseImportKvjob } from "./import-kvjob";
import { loadWalkPackageInput } from "./walk-package-load";
import { walkPackageResponse } from "./walk-package-response";

vi.mock("./walk-package-load", () => ({ loadWalkPackageInput: vi.fn() }));

it("reports the number of Nodes omitted by the actual job file builder (#655)", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const bytes = await doc.save();
  const node = { floorId: "f", pageIndex: 0, xPct: 0.4, yPct: 0.5 };
  vi.mocked(loadWalkPackageInput).mockResolvedValueOnce({
    walk: { id: "work", name: "Plan" }, pageOrder: null, pageLocations: [],
    nodes: [
      { ...node, id: "n1", title: "Door", nodeTypeId: "doors" },
      { ...node, id: "n2", title: "No category", nodeTypeId: null },
      { ...node, id: "n3", title: "No category either", nodeTypeId: null },
    ],
    categories: [{ id: "doors", name: "Doors" }],
    floors: [{
      id: "f", name: "Floor", level_index: 0, active_asset_id: "a",
      floor_assets: [{ id: "a", storage_path: "plan.pdf", format: "pdf", width: null, height: null }],
    }],
    download: async () => bytes,
  });
  const response = await walkPackageResponse({} as Parameters<typeof walkPackageResponse>[0], "work", {});
  expect(response?.headers.get("X-Kvjob-Nodes-Left-Out")).toBe("2");
  const zip = await JSZip.loadAsync(await response!.arrayBuffer());
  const pkg = JSON.parse(await zip.file("package.json")!.async("string"));
  expect(pkg.items.map((item: { tag: string }) => item.tag)).toEqual(["Door"]);
});

it("keeps every Node in a saved copy, and Walkthru reads them back with their photos (KAL-1001)", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const bytes = await doc.save();
  const node = { floorId: "f", pageIndex: 0, xPct: 0.4, yPct: 0.5 };
  vi.mocked(loadWalkPackageInput).mockResolvedValueOnce({
    walk: { id: "work", name: "Plan" }, pageOrder: null, pageLocations: [],
    nodes: [
      { ...node, id: "n1", title: "Door", nodeTypeId: "doors" },
      { ...node, id: "n2", title: "Loose wire", nodeTypeId: null, location: "Lobby", notes: ["Fix it"] },
      { ...node, id: "n3", title: "MDF", nodeTypeId: null },
    ],
    categories: [{ id: "doors", name: "Doors" }],
    media: [
      { id: "m1", nodeId: "n1", kind: "photo", capturedAtMs: 1, storagePath: "a.jpg" },
      { id: "m2", nodeId: "n2", kind: "photo", capturedAtMs: 2, storagePath: "b.jpg" },
    ],
    floors: [{
      id: "f", name: "Floor", level_index: 0, active_asset_id: "a",
      floor_assets: [{ id: "a", storage_path: "plan.pdf", format: "pdf", width: null, height: null }],
    }],
    download: async (path) => (path.endsWith(".jpg") ? new Uint8Array([1, 2, 3]) : bytes),
  });
  const response = await walkPackageResponse({} as Parameters<typeof walkPackageResponse>[0], "work", {}, undefined, { wholeCopy: true });
  expect(response?.headers.get("X-Kvjob-Nodes-Left-Out")).toBeNull();
  const file = await response!.arrayBuffer();
  const pkg = JSON.parse(await (await JSZip.loadAsync(file)).file("package.json")!.async("string"));
  // Survey and Plot read `items`, `media` and `closets`: nothing new for them there.
  expect(pkg.items.map((item: { tag: string }) => item.tag)).toEqual(["Door"]);
  expect(pkg.media.map((entry: { mediaId: string }) => entry.mediaId)).toEqual(["m1"]);
  expect(pkg.closets).toHaveLength(1);

  const { pages, leftOut } = await parseImportKvjob(new File([file], "Plan.kvjob"));
  expect(leftOut).toEqual({ pages: 0, media: 0, marks: 0 });
  expect(pages[0].pins.map(({ tag, categoryName, location, note, position, media }) => ({ tag, categoryName, location, note, position, photos: media.length }))).toEqual([
    { tag: "Door", categoryName: "Doors", location: undefined, note: undefined, position: { x: 0.4, y: 0.5 }, photos: 1 },
    { tag: "Loose wire", categoryName: undefined, location: "Lobby", note: "Fix it", position: { x: 0.4, y: 0.5 }, photos: 1 },
    { tag: "MDF", categoryName: undefined, location: undefined, note: undefined, position: { x: 0.4, y: 0.5 }, photos: 0 },
  ]);
});
