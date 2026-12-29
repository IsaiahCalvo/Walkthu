// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteNodeAction, restoreNodeAction, updateNodeAction } from "@/app/actions/node-actions";
import { confirmPlacedNode, confirmTakenOffNode } from "./confirm-placed-node";
import { flushPendingNodeChanges, listPendingNodeChanges, saveNodeChange } from "./node-change-outbox";
import { nodeCreateCommand, nodeDeleteCommand, nodeUpdateCommand } from "./node-history";
import { countNodesToSend, flushPendingNodes, keepPendingNode, listPendingNodes } from "./node-outbox";
import { INITIAL_PIN_STATE, pinReducer, type PinLayerAction } from "./pin-state";
import { deleteNodeOrStandIn, takeSetAside } from "./stand-in-nodes";
import { replayNodeHistoryCommand } from "./use-node-history";

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(async () => ({ ok: true, updatedAt: "2026-12-22T00:00:00.000Z" })),
  deleteNodeAction: vi.fn(async () => ({ ok: true })),
  restoreNodeAction: vi.fn(async () => ({ ok: true })),
}));

const WALK = "walk-1";
const place = { floorId: "floor-1", pageIndex: 0, xPct: 0.2, yPct: 0.2 };

function placeOffline(tempId: string, maybeSent?: true) {
  keepPendingNode({
    tempId,
    clientId: `client-${tempId}`,
    walkthroughId: WALK,
    ...place,
    nodeTypeId: null,
    title: "Node 1",
    placedAt: "2026-12-22T00:00:00.000Z",
    ...(maybeSent ? { maybeSent } : {}),
  });
}

function saved(tempId: string, id: string) {
  confirmPlacedNode({
    dispatch: vi.fn(),
    walkthroughId: WALK,
    tempId,
    node: { id, ...place, title: "Node 1", nodeTypeId: null, updatedAt: "2026-12-22T00:00:01.000Z" } as Parameters<
      typeof confirmPlacedNode
    >[0]["node"],
  });
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.clearAllMocks());

describe("undo of a Node that is not saved yet", () => {
  it("takes an offline Node back and Redo brings it back with its changes", async () => {
    placeOffline("optimistic-a");
    await saveNodeChange(WALK, "optimistic-a", { title: "C-1-01" });
    const step = nodeCreateCommand(WALK, "optimistic-a");

    expect(await replayNodeHistoryCommand("undo", step, vi.fn())).toBe(true);
    expect(listPendingNodes(WALK)).toEqual([]);
    expect(listPendingNodeChanges(WALK)).toEqual([]);

    expect(await replayNodeHistoryCommand("redo", step, vi.fn())).toBe(true);
    expect(listPendingNodes(WALK).map((node) => node.tempId)).toEqual(["optimistic-a"]);
    expect(listPendingNodeChanges(WALK)).toEqual([{ nodeId: "optimistic-a", fields: { title: "C-1-01" } }]);
    expect(deleteNodeAction).not.toHaveBeenCalled();
    expect(restoreNodeAction).not.toHaveBeenCalled();
  });

  it("uses the saved id for a step made before the Node was saved", async () => {
    placeOffline("optimistic-b");
    const step = nodeUpdateCommand(WALK, "optimistic-b", place, { ...place, xPct: 0.6 })!;
    saved("optimistic-b", "node-b");
    const dispatch = vi.fn();

    expect(await replayNodeHistoryCommand("undo", step, dispatch)).toBe(true);

    expect(updateNodeAction).toHaveBeenCalledWith(expect.objectContaining({ nodeId: "node-b", xPct: 0.2 }));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "NODE_POSITION_OPTIMISTIC", pinId: "node-b" }));
    expect(listPendingNodeChanges(WALK)).toEqual([]);
  });

  it("says once that a taken-back stand-in's saved Node has to go too", async () => {
    placeOffline("optimistic-c");
    await replayNodeHistoryCommand("undo", nodeCreateCommand(WALK, "optimistic-c"), vi.fn());
    expect(takeSetAside(WALK, "optimistic-c", "node-c")).toBe(true);
    expect(takeSetAside(WALK, "optimistic-c", "node-c")).toBe(false);
  });
});

describe("deleting a Node whose first save got no answer", () => {
  it("finds the saved one and deletes it; Undo then brings that one back", async () => {
    placeOffline("optimistic-lost", true);
    const step = nodeCreateCommand(WALK, "optimistic-lost");
    await deleteNodeOrStandIn(WALK, "optimistic-lost");
    expect(listPendingNodes(WALK)).toEqual([]);
    expect(countNodesToSend(WALK)).toBe(1);

    const onConfirmed = vi.fn();
    const node = { id: "node-lost", ...place, title: "Node 1", nodeTypeId: null, updatedAt: "2026-12-22T00:00:01.000Z" };
    await flushPendingNodes(WALK, {
      create: vi.fn(async () => ({ ok: true, node }) as never),
      onConfirmed,
      onRefused: vi.fn(),
    });

    expect(onConfirmed).not.toHaveBeenCalled();
    expect(countNodesToSend(WALK)).toBe(0);
    expect(listPendingNodeChanges(WALK)).toMatchObject([{ nodeId: "node-lost", deleted: true }]);
    expect(await replayNodeHistoryCommand("redo", step, vi.fn())).toBe(true);
    expect(listPendingNodeChanges(WALK).filter((change) => change.deleted)).toEqual([]);
  });

  it("Undo shows it again where it was last moved to, which the server never saw", async () => {
    placeOffline("optimistic-moved", true);
    await saveNodeChange(WALK, "optimistic-moved", { xPct: 0.7, yPct: 0.6 });
    const step = nodeDeleteCommand(WALK, ["optimistic-moved"])!;
    await deleteNodeOrStandIn(WALK, "optimistic-moved");

    let state = pinReducer(INITIAL_PIN_STATE, { type: "NODE_DELETED", nodeId: "optimistic-moved" });
    const dispatch = (action: PinLayerAction) => void (state = pinReducer(state, action));
    const node = { id: "node-moved", ...place, title: "Node 1", nodeTypeId: null, updatedAt: "2026-12-22T00:00:01.000Z" };
    await flushPendingNodes(WALK, {
      create: vi.fn(async () => ({ ok: true, node }) as never),
      onConfirmed: vi.fn(),
      onRefused: vi.fn(),
      onTakenOff: (pending, saved) =>
        confirmTakenOffNode({ dispatch, walkthroughId: WALK, tempId: pending.tempId, node: saved }),
    });
    expect(state.deletedNodeIds.has("node-moved")).toBe(true);
    await flushPendingNodeChanges(WALK);
    expect(deleteNodeAction).toHaveBeenCalledTimes(1);
    expect(listPendingNodeChanges(WALK)).toEqual([]);

    expect(await replayNodeHistoryCommand("undo", step, dispatch)).toBe(true);
    await vi.waitFor(() =>
      expect(updateNodeAction).toHaveBeenCalledWith({
        nodeId: "node-moved",
        xPct: 0.7,
        yPct: 0.6,
        expected: { ...place, title: "Node 1" },
      }),
    );
    expect(restoreNodeAction).toHaveBeenCalledWith({ nodeId: "node-moved" });
    expect(state.deletedNodeIds.has("node-moved")).toBe(false);
    expect(state.optimisticNodes.has("node-moved")).toBe(true);
  });
});

describe("a Node moved offline, then moved again as it is saved", () => {
  it("is checked against where the server has it, not against the move that never got there", async () => {
    placeOffline("optimistic-again");
    await saveNodeChange(WALK, "optimistic-again", { xPct: 0.5, yPct: 0.5 });
    vi.mocked(updateNodeAction).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    saved("optimistic-again", "node-again");
    await saveNodeChange(WALK, "optimistic-again", { xPct: 0.8, yPct: 0.8 }, { xPct: 0.5, yPct: 0.5 });
    await flushPendingNodeChanges(WALK);

    expect(updateNodeAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ xPct: 0.8, yPct: 0.8, expected: expect.objectContaining(place) }),
    );
  });
});
