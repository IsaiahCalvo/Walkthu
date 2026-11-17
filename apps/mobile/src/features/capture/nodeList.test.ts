import { describe, expect, it } from "vitest";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import { compareTags, nodeListRows, nodePlaceLine, nodesOnPage } from "./nodeList";

function node(id: string, title: string, extra: Partial<LocalNode> = {}): LocalNode {
  return {
    id,
    walkthrough_id: "w",
    floor_id: "f1",
    title,
    x: 10,
    y: 10,
    page_index: 0,
    recording_ms: 0,
    synced: 1,
    base_updated_at: null,
    deleted_at: null,
    node_type_id: null,
    location: null,
    ...extra,
  };
}

const camera: LocalNodeType = { id: "cam", walkthrough_id: "w", template_id: null, name: "Camera", color: "#e07a5e", sort_order: 0 };

describe("compareTags", () => {
  it("counts numbers as numbers", () => {
    expect(["Node 10", "Node 2", "node 1"].sort(compareTags)).toEqual(["node 1", "Node 2", "Node 10"]);
    expect(["C-1-10", "C-1-02", "C-1-9"].sort(compareTags)).toEqual(["C-1-02", "C-1-9", "C-1-10"]);
  });
});

describe("nodeListRows", () => {
  it("lists every page, sorted by page then Tag, with page numbers from 1", () => {
    const rows = nodeListRows(
      [node("a", "Node 10"), node("b", "Node 2", { page_index: 1 }), node("c", "Node 3")],
      [],
      "f1",
    );
    expect(rows.map((row) => [row.node.title, row.page])).toEqual([
      ["Node 3", 1],
      ["Node 10", 1],
      ["Node 2", 2],
    ]);
  });

  it("leaves out deleted Nodes and Nodes on another floor", () => {
    const rows = nodeListRows(
      [node("a", "Kept"), node("b", "Gone", { deleted_at: "2026-11-17" }), node("c", "Elsewhere", { floor_id: "f2" }), node("d", "No floor", { floor_id: null })],
      [],
      "f1",
    );
    expect(rows.map((row) => row.node.title)).toEqual(["Kept", "No floor"]);
  });

  it("finds by Tag, Category or Location, every word must match", () => {
    const nodes = [
      node("a", "C-1-01", { node_type_id: "cam", location: "Lobby" }),
      node("b", "Door 4", { location: "Stair B" }),
    ];
    expect(nodeListRows(nodes, [camera], "f1", "camera").map((r) => r.node.id)).toEqual(["a"]);
    expect(nodeListRows(nodes, [camera], "f1", "stair").map((r) => r.node.id)).toEqual(["b"]);
    expect(nodeListRows(nodes, [camera], "f1", " c-1 lobby ").map((r) => r.node.id)).toEqual(["a"]);
    expect(nodeListRows(nodes, [camera], "f1", "camera stair")).toEqual([]);
    expect(nodeListRows(nodes, [camera], "f1", "")[0].category?.name).toBe("Camera");
  });
});

describe("nodesOnPage", () => {
  it("keeps the page's live Nodes on this floor", () => {
    const nodes = [
      node("a", "One"),
      node("b", "Two", { page_index: 1 }),
      node("c", "Gone", { deleted_at: "2026-11-17" }),
      node("d", "Elsewhere", { floor_id: "f2" }),
      node("e", "No floor", { floor_id: null }),
    ];
    expect(nodesOnPage(nodes, "f1", 0).map((n) => n.id)).toEqual(["a", "e"]);
    expect(nodesOnPage(nodes, "f1", 1).map((n) => n.id)).toEqual(["b"]);
    expect(nodesOnPage(nodes, "f1", 2)).toEqual([]);
  });
});

describe("nodePlaceLine", () => {
  it("names each part that is set, in order", () => {
    expect(nodePlaceLine({ building: "A", wing: "East", floor_label: "2" })).toBe("Building A · Wing East · Floor 2");
    expect(nodePlaceLine({ building: " A ", wing: "", floor_label: null })).toBe("Building A");
    expect(nodePlaceLine({ building: null, wing: undefined, floor_label: "  " })).toBeNull();
  });
});

describe("nodeSpot", () => {
  it("turns the stored percent spot back into page fractions, kept on the page", async () => {
    const { nodeSpot } = await import("./nodeList");
    expect(nodeSpot({ x: 25, y: 75 })).toEqual({ xPct: 0.25, yPct: 0.75 });
    expect(nodeSpot({ x: -3, y: 140 })).toEqual({ xPct: 0, yPct: 1 });
  });
});

describe("Category filter", () => {
  const door: LocalNodeType = { ...camera, id: "door", name: "Door", sort_order: 1 };
  const nodes = [
    node("a", "C-1", { node_type_id: "cam" }),
    node("b", "D-1", { node_type_id: "door" }),
    node("c", "C-2", { node_type_id: "cam" }),
    node("d", "Note spot"),
    node("e", "Lost type", { node_type_id: "gone" }),
    node("f", "Other floor", { node_type_id: "cam", floor_id: "f2" }),
  ];

  it("counts each Category used on this floor, in Category order, with no-Category last", async () => {
    const { nodeCategoryCounts } = await import("./nodeList");
    expect(nodeCategoryCounts(nodes, [camera, door], "f1").map((row) => [row.name, row.count])).toEqual([
      ["Camera", 2],
      ["Door", 1],
      ["No category", 2],
    ]);
  });

  it("lists only the picked Category, or only Nodes with none, and still searches", () => {
    const titles = (category: string | null) =>
      nodeListRows(nodes, [camera, door], "f1", "", category).map((row) => row.node.title);
    expect(titles("cam")).toEqual(["C-1", "C-2"]);
    expect(titles(null)).toEqual(["Lost type", "Note spot"]);
    expect(nodeListRows(nodes, [camera, door], "f1", "2", "cam").map((row) => row.node.title)).toEqual(["C-2"]);
  });
});
