import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  restoreNodeAction: vi.fn(),
  updateNodeAction: vi.fn(),
}));
vi.mock("@/lib/walkthrough-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/walkthrough-events")>()),
  dispatchWalkthroughEvent: vi.fn(),
}));

import {
  isNodeHistoryCommand,
  nodeCreateCommand,
  nodeDeleteCommand,
  nodeUpdateCommand,
} from "./node-history";
import { INITIAL_PIN_STATE, pinReducer } from "./pin-state";
import { replayNodeHistoryCommand } from "./use-node-history";

describe("node history commands", () => {
  it("undoes a create with a delete and redoes it with a restore", () => {
    expect(nodeCreateCommand("w", "n1")).toEqual({
      walkthroughId: "w",
      undo: { ops: [{ type: "delete", nodeId: "n1" }] },
      redo: { ops: [{ type: "restore", nodeId: "n1" }] },
    });
  });

  it("undoes a multi delete by restoring every node", () => {
    const command = nodeDeleteCommand("w", ["a", "b"]);
    expect(command?.undo.ops).toEqual([
      { type: "restore", nodeId: "a" },
      { type: "restore", nodeId: "b" },
    ]);
    expect(nodeDeleteCommand("w", [])).toBeNull();
  });

  it("keeps only changed fields and skips no-op edits", () => {
    expect(
      nodeUpdateCommand("w", "n", { title: "Old" }, { title: "Old" }),
    ).toBeNull();
    const move = nodeUpdateCommand(
      "w",
      "n",
      { xPct: 0.1, yPct: 0.2 },
      { xPct: 0.3, yPct: 0.2 },
    );
    expect(move?.undo.ops[0]).toEqual({
      type: "update",
      nodeId: "n",
      fields: { xPct: 0.1 },
    });
    const type = nodeUpdateCommand(
      "w",
      "n",
      { nodeTypeId: null },
      { nodeTypeId: "camera" },
    );
    expect(type?.undo.ops[0]).toMatchObject({ fields: { nodeTypeId: null } });
    expect(type && isNodeHistoryCommand(type)).toBe(true);
  });
});

describe("replayNodeHistoryCommand", () => {
  it("brings a deleted node back on undo", async () => {
    const dispatch = vi.fn();
    const save = vi.fn(async () => true);
    const ok = await replayNodeHistoryCommand(
      "undo",
      nodeDeleteCommand("w", ["n1"])!,
      dispatch,
      save,
    );
    expect(ok).toBe(true);
    expect(dispatch).toHaveBeenCalledWith({
      type: "NODE_RESTORED",
      nodeId: "n1",
    });
    expect(save).toHaveBeenCalledWith({ type: "restore", nodeId: "n1" }, expect.any(String));
  });

  it("puts the screen and server back when a save fails", async () => {
    const dispatch = vi.fn();
    const save = vi
      .fn<(op: unknown) => Promise<boolean>>()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);
    const ok = await replayNodeHistoryCommand(
      "undo",
      nodeDeleteCommand("w", ["a", "b"])!,
      dispatch,
      save,
    );
    expect(ok).toBe(false);
    // a restored, b failed, then a deleted again.
    expect(save.mock.calls.map((call) => call[0])).toEqual([
      { type: "restore", nodeId: "a" },
      { type: "restore", nodeId: "b" },
      { type: "delete", nodeId: "a" },
    ]);
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "NODE_DELETED",
      nodeId: "b",
    });
  });
});

describe("NODE_RESTORED", () => {
  it("lifts the client tombstone", () => {
    const deleted = pinReducer(INITIAL_PIN_STATE, {
      type: "NODE_DELETED",
      nodeId: "n1",
    });
    expect(deleted.deletedNodeIds.has("n1")).toBe(true);
    const restored = pinReducer(deleted, {
      type: "NODE_RESTORED",
      nodeId: "n1",
    });
    expect(restored.deletedNodeIds.has("n1")).toBe(false);
  });
});
