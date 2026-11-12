import { describe, expect, it } from "vitest";
import type { NodeRecord } from "@/lib/walkthroughs";
import { INITIAL_PIN_STATE, pinReducer } from "./pin-state";
import {
  confirmOptimisticNode,
  isOptimisticNodeId,
  removeOptimisticNode,
} from "./pin-state-nodes";

const node = (overrides: Partial<NodeRecord> = {}): NodeRecord => ({
  id: "node-1",
  floor_id: "floor-1",
  title: "Node 1",
  pageIndex: 0,
  xPct: 0.25,
  yPct: 0.5,
  updated_at: "2026-01-01",
  nodeTypeId: null,
  created_during_recording_id: null,
  ...overrides,
});

describe("pin state node helpers", () => {
  it("confirms a temp node while carrying over title, popup, selection, and fresh-node state", () => {
    const tempNode = node({ id: "temp-1", title: "Draft" });
    const savedNode = node({ id: "real-1", title: "Server title" });

    const next = confirmOptimisticNode(
      {
        optimisticNodes: new Map([["temp-1", tempNode]]),
        optimisticTitles: new Map([["temp-1", "Typed title"]]),
        openPopupIds: new Set(["temp-1"]),
        selectedPinId: "temp-1",
        selectedPinIds: new Set(["temp-1"]),
        freshNodeId: "temp-1",
      },
      "temp-1",
      savedNode,
    );

    expect(next.optimisticNodes.has("temp-1")).toBe(false);
    expect(next.optimisticNodes.get("real-1")).toEqual({
      ...savedNode,
      title: "Typed title",
    });
    expect(next.optimisticTitles.get("real-1")).toBe("Typed title");
    expect(Array.from(next.openPopupIds)).toEqual(["real-1"]);
    expect(next.selectedPinId).toBe("real-1");
    expect(Array.from(next.selectedPinIds)).toEqual(["real-1"]);
    expect(next.freshNodeId).toBe("real-1");
  });

  it("removes a temp node from optimistic maps and related UI state", () => {
    const next = removeOptimisticNode(
      {
        optimisticNodes: new Map([["temp-1", node({ id: "temp-1" })]]),
        openPopupIds: new Set(["temp-1", "other"]),
        selectedPinId: "temp-1",
        selectedPinIds: new Set(["temp-1", "other"]),
        freshNodeId: "temp-1",
      },
      "temp-1",
    );

    expect(next.optimisticNodes.has("temp-1")).toBe(false);
    expect(Array.from(next.openPopupIds)).toEqual(["other"]);
    expect(next.selectedPinId).toBeNull();
    expect(Array.from(next.selectedPinIds)).toEqual(["other"]);
    expect(next.freshNodeId).toBeNull();
  });

  it("keeps a node deleted before its create confirms hidden and queues the server delete", () => {
    const tempId = "optimistic-abc";
    let state = pinReducer(INITIAL_PIN_STATE, {
      type: "OPTIMISTIC_NODE_ADDED",
      node: node({ id: tempId }),
    });
    state = pinReducer(state, { type: "PIN_CREATED_OPEN_POPUP", nodeId: tempId });
    state = pinReducer(state, { type: "NODE_DELETED", nodeId: tempId });

    expect(state.openPopupIds.has(tempId)).toBe(false);
    expect(state.freshNodeId).toBeNull();

    state = pinReducer(state, {
      type: "OPTIMISTIC_NODE_CONFIRMED",
      tempId,
      node: node({ id: "real-1" }),
    });

    expect(state.optimisticNodes.size).toBe(0);
    expect(state.deletedNodeIds.has("real-1")).toBe(true);
    expect(state.selectedPinIds.has("real-1")).toBe(false);
    expect(Array.from(state.pendingServerNodeDeletes)).toEqual(["real-1"]);

    state = pinReducer(state, { type: "PENDING_NODE_DELETE_SENT", nodeId: "real-1" });
    expect(state.pendingServerNodeDeletes.size).toBe(0);
  });

  it("recognizes client ids for nodes still being created", () => {
    expect(isOptimisticNodeId("optimistic-123")).toBe(true);
    expect(isOptimisticNodeId("3f1c2a9e-0000-4000-8000-000000000000")).toBe(false);
  });

  it("brings a node back when its server delete fails", () => {
    let state = pinReducer(INITIAL_PIN_STATE, { type: "NODE_DELETED", nodeId: "real-1" });
    expect(state.deletedNodeIds.has("real-1")).toBe(true);
    state = pinReducer(state, { type: "NODE_DELETE_FAILED", nodeId: "real-1" });
    expect(state.deletedNodeIds.has("real-1")).toBe(false);
  });
});
