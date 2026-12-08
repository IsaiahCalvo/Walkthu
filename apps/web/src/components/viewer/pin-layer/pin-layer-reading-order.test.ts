import { describe, expect, it } from "vitest";
import type { NodeRecord } from "@/lib/walkthroughs";
import { bucketPinLayerNodesByPage, getPinLayerPageNodes } from "./pin-layer-model";

// PR 993 tester note: Tab met a page's Nodes newest edit first (Node 7
// before Node 1), because the server lists Nodes by updated_at, newest
// first. Each page's Nodes now sit in reading order: top to bottom, then
// left to right, and editing one doesn't move it.
const node = (id: string, xPct: number, yPct: number, updated_at = "2026-01-01"): NodeRecord => ({
  id,
  floor_id: "floor-1",
  title: id,
  pageIndex: 0,
  xPct,
  yPct,
  updated_at,
  nodeTypeId: null,
  created_during_recording_id: null,
});

const page = { floorId: "floor-1", pageIndex: 0 };
const ids = (nodes: readonly NodeRecord[]) => nodes.map((n) => n.id);

describe("a page's Nodes in reading order", () => {
  it("orders top to bottom, then left to right, whatever the server order", () => {
    const serverOrder = [
      node("bottom", 10, 80, "2026-01-07"),
      node("top-right", 70, 10, "2026-01-06"),
      node("middle", 40, 50, "2026-01-05"),
      node("top-left", 20, 10, "2026-01-01"),
    ];
    expect(ids(getPinLayerPageNodes(bucketPinLayerNodesByPage(serverOrder), page))).toEqual([
      "top-left",
      "top-right",
      "middle",
      "bottom",
    ]);
  });

  it("keeps the order when a Node's edit moves it to the front of the server list", () => {
    const a = node("a", 10, 10);
    const b = node("b", 10, 20);
    const before = ids(getPinLayerPageNodes(bucketPinLayerNodesByPage([b, a]), page));
    const after = ids(
      getPinLayerPageNodes(bucketPinLayerNodesByPage([{ ...b, updated_at: "2026-02-01" }, a]), page),
    );
    expect(before).toEqual(["a", "b"]);
    expect(after).toEqual(before);
  });

  it("breaks a tie on the same spot by id, so the order never flips", () => {
    const one = node("n-1", 30, 30);
    const two = node("n-2", 30, 30);
    expect(ids(getPinLayerPageNodes(bucketPinLayerNodesByPage([two, one]), page))).toEqual(["n-1", "n-2"]);
  });
});
