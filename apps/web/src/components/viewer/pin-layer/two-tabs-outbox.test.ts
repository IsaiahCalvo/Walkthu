// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(),
  deleteNodeAction: vi.fn(),
  restoreNodeAction: vi.fn(),
}));

import { flushPendingNodeChanges, listPendingNodeChanges, queueNodeChange } from "./node-change-outbox";
import { keepPendingNode, listPendingNodes, pendingNodeGoneInOtherTab, type PendingNode } from "./node-outbox";

function pending(id: string, second = 0): PendingNode {
  return {
    tempId: `optimistic-${id}`,
    clientId: id,
    walkthroughId: "w1",
    floorId: "f1",
    pageIndex: 0,
    xPct: 0.5,
    yPct: 0.5,
    nodeTypeId: null,
    title: "Node",
    placedAt: `2026-12-22T00:00:0${second}.000Z`,
  };
}

/** Runs `write` while `other` saves from a second tab, after this tab has read. */
function withOtherTabSavingAfterRead(other: () => void, write: () => void) {
  const setItem = Storage.prototype.setItem;
  let saved = false;
  const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (!saved) {
      saved = true;
      other();
    }
    setItem.call(this, key, value);
  });
  write();
  spy.mockRestore();
}

describe("two tabs on one walk (#816)", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps both tabs' Nodes when they are placed at the same moment", () => {
    withOtherTabSavingAfterRead(
      () => keepPendingNode(pending("bbbb2222")),
      () => keepPendingNode(pending("aaaa1111")),
    );
    expect(listPendingNodes("w1").map((node) => node.clientId).sort()).toEqual(["aaaa1111", "bbbb2222"]);
  });

  it("keeps both tabs' changes when two Nodes are moved at the same moment", () => {
    withOtherTabSavingAfterRead(
      () => queueNodeChange("w1", "n2", { fields: { xPct: 0.9 } }),
      () => queueNodeChange("w1", "n1", { fields: { xPct: 0.1 } }),
    );
    expect(listPendingNodeChanges("w1").map((row) => row.nodeId).sort()).toEqual(["n1", "n2"]);
  });

  it("carries over what an earlier version kept as one list, oldest Node first", () => {
    window.localStorage.setItem("walkthru:pending-nodes:w1", JSON.stringify([pending("bbbb2222", 2), pending("aaaa1111", 1)]));
    window.localStorage.setItem("walkthru:pending-node-changes:w1", JSON.stringify([{ nodeId: "n1", fields: { xPct: 0.1 } }]));
    expect(listPendingNodes("w1").map((node) => node.clientId)).toEqual(["aaaa1111", "bbbb2222"]);
    expect(listPendingNodeChanges("w1")).toEqual([{ nodeId: "n1", fields: { xPct: 0.1 } }]);
    expect(window.localStorage.getItem("walkthru:pending-nodes:w1")).toBeNull();
    keepPendingNode(pending("cccc3333", 3));
    expect(listPendingNodes("w1")).toHaveLength(3);
    // Another walk whose id starts the same is left alone.
    expect(listPendingNodes("w")).toEqual([]);
  });

  it("says which Node another tab sent, and nothing for one it only kept", () => {
    const key = "walkthru:pending-nodes:w1:optimistic-aaaa1111";
    expect(pendingNodeGoneInOtherTab("w1", new StorageEvent("storage", { key, newValue: null }))).toBe("optimistic-aaaa1111");
    expect(pendingNodeGoneInOtherTab("w1", new StorageEvent("storage", { key, newValue: "{}" }))).toBeNull();
    expect(pendingNodeGoneInOtherTab("w2", new StorageEvent("storage", { key, newValue: null }))).toBeNull();
  });

  it("a send that never answers is tried again later instead of blocking the rest", async () => {
    vi.useFakeTimers();
    queueNodeChange("w1", "n1", { fields: { xPct: 0.1 } });
    const update = vi.fn(() => new Promise<never>(() => {}));
    const run = flushPendingNodeChanges("w1", { update, remove: vi.fn() });
    await vi.advanceTimersByTimeAsync(31_000);
    expect(await run).toBe(0);
    expect(listPendingNodeChanges("w1")).toHaveLength(1);
    vi.useRealTimers();
  });
});
