// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

const updateNodeAction = vi.fn();
const deleteNodeAction = vi.fn();
vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: (...args: unknown[]) => updateNodeAction(...args),
  deleteNodeAction: (...args: unknown[]) => deleteNodeAction(...args),
}));

import {
  cancelQueuedDelete,
  deleteNodeKeepingOffline,
  flushPendingNodeChanges,
  listPendingNodeChanges,
  renamePendingNodeChange,
  saveNodeChange,
} from "./node-change-outbox";

const offline = () => Promise.reject(new Error("Failed to fetch"));

describe("Node changes made with no connection (KAL-688)", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it("saves straight away when the server answers", async () => {
    updateNodeAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    expect(await saveNodeChange("w1", "n1", { xPct: 0.3, yPct: 0.4 })).toEqual({ ok: true, updatedAt: "now" });
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });

  it("keeps an offline move, merges later changes into one save, and sends it", async () => {
    updateNodeAction.mockImplementation(offline);
    const first = await saveNodeChange("w1", "n1", { xPct: 0.3, yPct: 0.4 });
    expect(first).toMatchObject({ ok: true, queued: true });
    // A newer change joins the waiting one without a server call.
    await saveNodeChange("w1", "n1", { nodeTypeId: "cat-1" });
    await saveNodeChange("w1", "n1", { xPct: 0.5, yPct: 0.6 });
    expect(listPendingNodeChanges("w1")).toEqual([
      { nodeId: "n1", fields: { xPct: 0.5, yPct: 0.6, nodeTypeId: "cat-1" } },
    ]);

    // Let the background try (still offline) finish first.
    expect(await flushPendingNodeChanges("w1")).toBe(0);
    updateNodeAction.mockReset();
    updateNodeAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    expect(await flushPendingNodeChanges("w1")).toBe(1);
    expect(updateNodeAction).toHaveBeenCalledTimes(1);
    expect(updateNodeAction).toHaveBeenCalledWith({ nodeId: "n1", xPct: 0.5, yPct: 0.6, nodeTypeId: "cat-1" });
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });

  // A phone can end a hidden app while its saves hang on a dead connection (KAL-1017).
  it("keeps a move still on its way while the page is hidden, and what joins it for good", async () => {
    const show = (state: "hidden" | "visible") => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    const answers: Array<(value: unknown) => void> = [];
    updateNodeAction.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const move = saveNodeChange("w1", "n1", { xPct: 0.3, yPct: 0.4 });
    expect(listPendingNodeChanges("w1")).toEqual([]);
    show("hidden");
    expect(listPendingNodeChanges("w1")).toEqual([{ nodeId: "n1", fields: { xPct: 0.3, yPct: 0.4 } }]);
    show("visible");
    expect(listPendingNodeChanges("w1")).toEqual([]);
    show("hidden");
    // Typed just before the page went: it joins the row, which then waits for real.
    await saveNodeChange("w1", "n1", { title: "C-1" });
    answers[0]!({ ok: true, updatedAt: "now" });
    await move;
    expect(listPendingNodeChanges("w1")[0]?.fields).toMatchObject({ title: "C-1" });
    show("visible");
    expect(listPendingNodeChanges("w1")[0]?.fields).toMatchObject({ title: "C-1" });
    answers.slice(1).forEach((answer) => answer({ ok: true, updatedAt: "now" }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });

  it("keeps an offline delete; undo before it is sent just forgets it", async () => {
    deleteNodeAction.mockImplementation(offline);
    expect(await deleteNodeKeepingOffline("w1", "n1")).toMatchObject({ ok: true, queued: true });
    expect(listPendingNodeChanges("w1")).toEqual([{ nodeId: "n1", fields: {}, deleted: true }]);
    expect(cancelQueuedDelete("w1", "n1")).toBe(true);
    deleteNodeAction.mockReset();
    await flushPendingNodeChanges("w1");
    expect(deleteNodeAction).not.toHaveBeenCalled();
  });

  it("holds changes to a Node placed offline until it has its saved id", async () => {
    expect(await saveNodeChange("w1", "optimistic-abc", { xPct: 0.1, yPct: 0.2 })).toMatchObject({ queued: true });
    expect(updateNodeAction).not.toHaveBeenCalled();
    updateNodeAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    expect(await flushPendingNodeChanges("w1")).toBe(0);
    renamePendingNodeChange("w1", "optimistic-abc", "real-1");
    expect(await flushPendingNodeChanges("w1")).toBe(1);
    expect(updateNodeAction).toHaveBeenCalledWith({ nodeId: "real-1", xPct: 0.1, yPct: 0.2 });
  });

  it("stops while still offline and drops a refused change", async () => {
    updateNodeAction.mockImplementation(offline);
    await saveNodeChange("w1", "n1", { xPct: 0.3, yPct: 0.4 });
    await saveNodeChange("w1", "n2", { xPct: 0.3, yPct: 0.4 });
    expect(await flushPendingNodeChanges("w1")).toBe(0);
    expect(listPendingNodeChanges("w1")).toHaveLength(2);

    updateNodeAction.mockReset();
    updateNodeAction
      .mockResolvedValueOnce({ ok: false, reason: "Node not found." })
      .mockResolvedValueOnce({ ok: true, updatedAt: "now" });
    const onRefused = vi.fn();
    expect(
      await flushPendingNodeChanges("w1", { update: updateNodeAction, remove: deleteNodeAction, onRefused }),
    ).toBe(1);
    expect(onRefused).toHaveBeenCalledWith(expect.objectContaining({ nodeId: "n1" }), "Node not found.");
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });
});
