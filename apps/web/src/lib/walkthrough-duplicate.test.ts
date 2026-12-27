import { describe, expect, it } from "vitest";
import { buildDuplicatePlan, duplicateName, type DuplicateSourceRows } from "./walkthrough-duplicate";

const user = "u0000000-0000-4000-8000-000000000001";
const copy = "c0000000-0000-4000-8000-000000000001";

function ids() {
  let n = 0;
  return () => `new-${++n}`;
}

const rows: DuplicateSourceRows = {
  floors: [
    { id: "f1", active_asset_id: "pdf1" },
    { id: "f2", active_asset_id: "png1" },
  ],
  assets: [
    { id: "pdf1", floor_id: "f1", storage_path: "u/w/source/pdf1/v1/set.pdf", source_asset_id: null, kind: "source", format: "pdf", original_filename: "set.pdf" },
    { id: "jpg1", floor_id: "f1", storage_path: "u/w/raster/jpg1/v1/first-page.jpg", source_asset_id: "pdf1", kind: "raster", format: "jpeg", original_filename: "first-page.jpg" },
    { id: "old", floor_id: "f1", storage_path: "u/w/source/old/v1/old.pdf", source_asset_id: null, kind: "source", format: "pdf", original_filename: "old.pdf" },
    { id: "png1", floor_id: "f2", storage_path: "u/w/source/png1/v1/roof.png", source_asset_id: null, kind: "source", format: "png", original_filename: "roof.png" },
  ],
  nodes: [
    { id: "n1", floor_id: "f1" },
    { id: "n2", floor_id: "gone" },
  ],
  media: [
    { id: "m1", node_id: "n1", storage_path: "u/walkthroughs/w/nodes/n1/media/m1.JPG" },
    { id: "m2", node_id: "n2", storage_path: "u/walkthroughs/w/nodes/n2/media/m2.jpg" },
  ],
  drawingNotes: [
    { node_id: "n1", drawing_path: "u/walkthroughs/w/nodes/n1/media/d1.png" },
    { node_id: null, drawing_path: "u/walkthroughs/w/notes/d2" },
  ],
  nodeTypes: [{ id: "t1", icon_storage_path: "u/node-types/t1/icon.svg" }],
};

describe("duplicateName", () => {
  it("adds (Copy) and stays within 200 characters", () => {
    expect(duplicateName("Collier NYC")).toBe("Collier NYC (Copy)");
    expect(duplicateName("  ")).toBe("Untitled walkthrough (Copy)");
    const long = duplicateName("x".repeat(250));
    expect(long).toHaveLength(200);
    expect(long.endsWith(" (Copy)")).toBe(true);
  });

  it("counts on when the name is taken, and never nests (Copy)", () => {
    expect(duplicateName("Collier NYC", ["Collier NYC (copy)"])).toBe("Collier NYC (Copy 2)");
    expect(duplicateName("Collier NYC (Copy)", ["Collier NYC (Copy)", "Collier NYC (Copy 2)"])).toBe("Collier NYC (Copy 3)");
  });
});

describe("buildDuplicatePlan", () => {
  const plan = buildDuplicatePlan({ userId: user, walkthroughId: copy, name: "A (Copy)", rows, newId: ids() });
  const prefix = `${user}/walkthroughs/${copy}/`;

  it("copies each floor's current drawing and its preview, not older drawings", () => {
    expect(Object.keys(plan.floors)).toEqual(["f1", "f2"]);
    expect(Object.keys(plan.assets).sort()).toEqual(["jpg1", "pdf1", "png1"]);
    expect(plan.assets.pdf1.path).toBe(`${prefix}floors/${plan.assets.pdf1.id}/set.pdf`);
    expect(plan.blobs["u/w/source/pdf1/v1/set.pdf"]).toBe(plan.assets.pdf1.path);
    expect(plan.blobs["u/w/source/old/v1/old.pdf"]).toBeUndefined();
  });

  it("copies nodes on copied floors and their media", () => {
    expect(Object.keys(plan.nodes)).toEqual(["n1"]);
    expect(Object.keys(plan.media)).toEqual(["m1"]);
    expect(plan.media.m1.path).toBe(`${prefix}nodes/${plan.nodes.n1}/media/${plan.media.m1.id}.jpg`);
  });

  it("gives drawings and Category icons new files in the copy's folder", () => {
    expect(plan.blobs["u/walkthroughs/w/nodes/n1/media/d1.png"]).toMatch(
      new RegExp(`^${prefix}nodes/${plan.nodes.n1}/media/new-\\d+\\.png$`),
    );
    expect(plan.blobs["u/walkthroughs/w/notes/d2"]).toMatch(new RegExp(`^${prefix}notes/new-\\d+\\.bin$`));
    expect(plan.blobs["u/node-types/t1/icon.svg"]).toBe(`${prefix}node-types/${plan.nodeTypes.t1}/icon.svg`);
  });

  it("puts every new file under the copy's own folder", () => {
    for (const path of Object.values(plan.blobs)) expect(path.startsWith(prefix)).toBe(true);
    expect(new Set(Object.values(plan.blobs)).size).toBe(Object.keys(plan.blobs).length);
  });
});
