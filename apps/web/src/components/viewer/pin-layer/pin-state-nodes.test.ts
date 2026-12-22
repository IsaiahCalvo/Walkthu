import { describe, expect, it } from "vitest";
import type { NodeRecord } from "@/lib/walkthroughs";
import { INITIAL_PIN_STATE, pinReducer } from "./pin-state";
import {
  confirmOptimisticNode,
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
    expect(next.freshNodeId).toBe("real-1");
    // The open pop-up keeps its stand-in key, so a Tag being typed survives (Walkthu #346).
    expect(next.popupKeys?.get("real-1")).toBe("temp-1");
  });

  it("gives no pop-up key when the stand-in's pop-up was closed", () => {
    const next = confirmOptimisticNode(
      {
        optimisticNodes: new Map([["temp-1", node({ id: "temp-1" })]]),
        optimisticTitles: new Map(),
        openPopupIds: new Set(),
        selectedPinId: null,
        freshNodeId: null,
      },
      "temp-1",
      node({ id: "real-1" }),
    );
    expect(next.popupKeys?.get("real-1")).toBeUndefined();
  });

  it("keeps a move, Category, notes, pick and side panel made before the save landed", () => {
    let state = pinReducer(INITIAL_PIN_STATE, { type: "OPTIMISTIC_NODE_ADDED", node: node({ id: "temp-1" }) });
    state = pinReducer(state, { type: "NODE_POSITION_OPTIMISTIC", pinId: "temp-1", xPct: 0.7, yPct: 0.8 });
    state = pinReducer(state, { type: "NODE_TYPE_OPTIMISTIC", pinId: "temp-1", nodeTypeId: "camera" });
    state = pinReducer(state, { type: "NODE_NOTES_OPTIMISTIC", pinId: "temp-1", text: "notes" });
    state = pinReducer(state, { type: "SIDEBAR_OPENED", pinId: "temp-1" });
    state = { ...state, selectedPinIds: new Set(["temp-1", "other"]) };

    state = pinReducer(state, { type: "OPTIMISTIC_NODE_CONFIRMED", tempId: "temp-1", node: node({ id: "real-1" }) });

    expect(state.optimisticPositions.get("real-1")).toEqual({ xPct: 0.7, yPct: 0.8 });
    expect(state.optimisticNodeTypeIds.get("real-1")).toBe("camera");
    expect(state.recentNoteText.get("real-1")).toBe("notes");
    expect(state.sidebarPinId).toBe("real-1");
    expect([...state.selectedPinIds]).toEqual(["real-1", "other"]);
    expect(state.optimisticPositions.has("temp-1")).toBe(false);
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
});
