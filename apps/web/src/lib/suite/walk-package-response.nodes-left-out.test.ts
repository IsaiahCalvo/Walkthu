import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { expect, it, vi } from "vitest";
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
