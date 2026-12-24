import { describe, expect, it, vi } from "vitest";
import { sharedLinkExportSource, sharedLinkPhotoClient, sharedPlanUrl, type SharedLinkData } from "./shared-link-source";

const stroke = { points: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.2, yPct: 0.2 }], color: "#ff0000", opacity: 1, widthPx: 2 };
const node = (id: string, floor_id: string, more = {}) => ({ id, floor_id, title: id, pageIndex: 0, xPct: 0.5, yPct: 0.5, updated_at: "", ...more });
const photo = (id: string, node_id: string, captured_at_ms: number, more = {}) => ({ id, node_id, kind: "photo", captured_at_ms, storage_path: `p/${id}`, signedUrl: `/api/shared/t/asset?path=${id}`, ...more });

const data = {
  id: "w",
  floors: [{ id: "f1", floor_assets: [{ id: "a1", signedUrl: "/api/shared/t/asset?path=plan" }, { id: "a2" }] }],
  nodes: [node("n1", "f1", { nodeTypeId: "camera", building: "East" }), node("n2", "f1"), node("n3", "f2")],
  nodeTypes: [{ id: "camera", name: "Camera", color: "#00ff00", fill_color: null }],
  nodeNotes: { n1: { text: "Above the door" } },
  walkthroughNotes: { text: "Call first" },
  nodeMedia: { n1: [photo("late", "n1", 2), photo("early", "n1", 1), photo("clip", "n1", 0, { kind: "video" })] },
  annotationsByPage: {
    "f1:0": [{ id: "m1", floor_id: "f1", pageIndex: 0, kind: "pen", stroke }],
    "f2:0": [{ id: "m2", floor_id: "f2", pageIndex: 0, kind: "pen", stroke }],
  },
  importedPdfAnnotationEditsByAssetPage: { x: [{ floorId: "f1", assetId: "a1", sourceId: "e1" }, { floorId: "f1", assetId: "a2", sourceId: "e2" }] },
} as unknown as SharedLinkData;

describe("what a public link's page exports (KAL-1001)", () => {
  it("takes one plan's marks, Nodes and notes from the page, and nothing from the database", () => {
    const source = sharedLinkExportSource(data, { floorId: "f1", assetId: "a1" });
    expect(source.annotations.map((mark) => mark.id)).toEqual(["m1"]);
    expect(source.importedEdits.map((edit) => edit.sourceId)).toEqual(["e1"]);
    expect(source.nodes.map((each) => [each.id, each.categoryName, each.note])).toEqual([["n1", "Camera", "Above the door"], ["n2", null, undefined]]);
    expect(source.nodes[0]!.building).toBe("East");
    expect(source.walkNote).toBe("Call first");
  });

  it("makes no file at all when a mark can't be drawn, as with an account", () => {
    const bad = { ...data, annotationsByPage: { "f1:0": [{ id: "bad", floor_id: "f1", pageIndex: 0, kind: "pen", stroke: null }] } } as unknown as SharedLinkData;
    expect(() => sharedLinkExportSource(bad, { floorId: "f1", assetId: "a1" })).toThrow();
  });

  it("reads the plan at the link's own address", () => {
    expect(sharedPlanUrl(data, "a1")).toBe("/api/shared/t/asset?path=plan");
    expect(sharedPlanUrl(data, "a2")).toBeNull();
  });

  it("reads each Node's photos at the link's own addresses, oldest first", async () => {
    const fetcher = vi.fn(async () => new Response("jpg"));
    const client = sharedLinkPhotoClient(data, fetcher as unknown as typeof fetch);
    const { data: rows } = await client.from("media_assets").select("").eq("kind", "photo").is("deleted_at", null).in("node_id", ["n1"]).order("captured_at_ms", { ascending: true });
    expect((rows as { id: string }[]).map((row) => row.id)).toEqual(["early", "late"]);
    expect((await client.storage.from("b").download("p/early")).data).not.toBeNull();
    expect(fetcher).toHaveBeenCalledWith("/api/shared/t/asset?path=early");
    expect((await client.storage.from("b").download("p/other")).data).toBeNull();
  });
});
