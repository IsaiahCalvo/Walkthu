// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteNodeAction, restoreNodeAction, updateNodeAction } from "@/app/actions/node-actions";
import { confirmPlacedNode } from "./confirm-placed-node";
import { listPendingNodeChanges, saveNodeChange } from "./node-change-outbox";
import { nodeCreateCommand, nodeUpdateCommand } from "./node-history";
import { keepPendingNode, listPendingNodes } from "./node-outbox";
import { takeSetAside } from "./stand-in-nodes";
import { replayNodeHistoryCommand } from "./use-node-history";

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(async () => ({ ok: true, updatedAt: "2026-12-22T00:00:00.000Z" })),
  deleteNodeAction: vi.fn(async () => ({ ok: true })),
  restoreNodeAction: vi.fn(async () => ({ ok: true })),
}));

const WALK = "walk-1";
const place = { floorId: "floor-1", pageIndex: 0, xPct: 0.2, yPct: 0.2 };

function placeOffline(tempId: string) {
  keepPendingNode({
    tempId,
    clientId: `client-${tempId}`,
    walkthroughId: WALK,
    ...place,
    nodeTypeId: null,
    title: "Node 1",
    placedAt: "2026-12-22T00:00:00.000Z",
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
    expect(takeSetAside("optimistic-c")).toBe(true);
    expect(takeSetAside("optimistic-c")).toBe(false);
  });
});
