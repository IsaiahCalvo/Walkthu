// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updateNodeAction = vi.fn();
const deleteNodeAction = vi.fn();
const restoreNodeAction = vi.fn();
vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: (...args: unknown[]) => updateNodeAction(...args),
  deleteNodeAction: (...args: unknown[]) => deleteNodeAction(...args),
  restoreNodeAction: (...args: unknown[]) => restoreNodeAction(...args),
}));

import {
  cancelQueuedDelete,
  restoreNodeKeepingOffline,
  deleteNodeKeepingOffline,
  flushPendingNodeChanges,
  listPendingNodeChanges,
  queueNodeChange,
  saveNodeChange,
} from "./node-change-outbox";
import { onNodeChangeRefused, type NodeChangeRefused } from "./node-change-refusals";

import { nodeMovedSince } from "@/lib/node-change-conflict";
import { nodeUpdateCommand } from "./node-history";
import { replayNodeHistoryCommand } from "./use-node-history";

const offline = () => Promise.reject(new TypeError("Failed to fetch"));

let refused: NodeChangeRefused[];
let stop: () => void;

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
  refused = [];
  stop = onNodeChangeRefused((event) => refused.push(event));
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

// #610: queued Node changes carried no version, so they replaced newer work.
describe("a move kept offline", () => {
  it("goes up with where the Node was, and the first spot is kept as later moves join", async () => {
    updateNodeAction.mockImplementation(offline);
    await saveNodeChange("w1", "n1", { xPct: 0.2, yPct: 0.3 }, { xPct: 0.5, yPct: 0.5 });
    await saveNodeChange("w1", "n1", { xPct: 0.25, yPct: 0.35 }, { xPct: 0.2, yPct: 0.3 });
    await flushPendingNodeChanges("w1");

    updateNodeAction.mockReset();
    updateNodeAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    expect(await flushPendingNodeChanges("w1")).toBe(1);
    expect(updateNodeAction).toHaveBeenCalledWith({
      nodeId: "n1",
      xPct: 0.25,
      yPct: 0.35,
      expected: { xPct: 0.5, yPct: 0.5 },
    });
  });

  it.each(["undo", "redo"] as const)("keeps a newer remote move when an offline %s reconnects", async (direction) => {
    const before = { xPct: 0.2, yPct: 0.3, floorId: "f1", pageIndex: 1 };
    const after = { ...before, xPct: 0.5 };
    const base = direction === "undo" ? after : before;
    const command = nodeUpdateCommand("w1", "n1", before, after)!;
    updateNodeAction.mockImplementation(offline);
    expect(await replayNodeHistoryCommand(direction, command, vi.fn())).toBe(true);

    const remote = { page_index: 2, floor_id: "f2", x_pct: 0.8, y_pct: 0.9 };
    updateNodeAction.mockImplementation(({ expected, xPct, yPct }) => {
      if (expected && nodeMovedSince(expected, remote)) {
        return Promise.resolve({
          ok: false, reason: "moved elsewhere",
          movedTo: { xPct: remote.x_pct, yPct: remote.y_pct, floorId: remote.floor_id, pageIndex: remote.page_index },
        });
      }
      remote.x_pct = xPct;
      remote.y_pct = yPct;
      return Promise.resolve({ ok: true, updatedAt: "now" });
    });
    expect(await flushPendingNodeChanges("w1")).toBe(0);
    expect(updateNodeAction).toHaveBeenLastCalledWith(expect.objectContaining({ expected: base }));
    expect(remote).toEqual({ page_index: 2, floor_id: "f2", x_pct: 0.8, y_pct: 0.9 });
    expect(refused).toHaveLength(1);
  });

  it("gives way to a newer spot, says so, and still sends the rest of the change", async () => {
    updateNodeAction.mockImplementation(offline);
    await saveNodeChange("w1", "n1", { xPct: 0.2, yPct: 0.3 }, { xPct: 0.5, yPct: 0.5 });
    await saveNodeChange("w1", "n1", { nodeTypeId: "cat-1" });
    await flushPendingNodeChanges("w1");

    updateNodeAction.mockReset();
    const movedTo = { pageIndex: 0, xPct: 0.8, yPct: 0.9, floorId: "f1" };
    updateNodeAction
      .mockResolvedValueOnce({ ok: false, reason: "moved elsewhere", movedTo })
      .mockResolvedValueOnce({ ok: true, updatedAt: "now" });
    const onRefused = vi.fn();
    await flushPendingNodeChanges("w1", { update: updateNodeAction, remove: deleteNodeAction, onRefused });

    expect(onRefused).toHaveBeenCalledWith(expect.objectContaining({ nodeId: "n1" }), "moved elsewhere", { movedTo });
    expect(refused).toEqual([expect.objectContaining({ walkthroughId: "w1", reason: "moved elsewhere", refusal: { movedTo } })]);
    expect(updateNodeAction).toHaveBeenLastCalledWith({ nodeId: "n1", nodeTypeId: "cat-1" });
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });
});

// #1026: two people on one Node, and the last Tag won with nobody told.
describe("a Tag someone else changed meanwhile", () => {
  const renamed = { ok: false, reason: "changed elsewhere", renamedTo: "Theirs" };

  it("is told at once when saved with a connection, and so is a Node someone deleted", async () => {
    updateNodeAction.mockResolvedValueOnce(renamed);
    expect(await saveNodeChange("w1", "n1", { title: "Mine" }, { title: "Before" })).toEqual(renamed);
    expect(updateNodeAction).toHaveBeenCalledWith({ nodeId: "n1", title: "Mine", expected: { title: "Before" } });
    updateNodeAction.mockResolvedValueOnce({ ok: false, reason: "Node not found." });
    await saveNodeChange("w1", "n2", { nodeTypeId: "cat-1" });
    updateNodeAction.mockResolvedValueOnce({ ok: false, reason: "Location too long." });
    await saveNodeChange("w1", "n3", { location: "x" });
    expect(refused.map((event) => [event.change.nodeId, event.refusal])).toEqual([
      ["n1", { renamedTo: "Theirs" }],
      ["n2", undefined],
    ]);
  });

  it("stays when mine comes up from offline, and the rest of my change still goes", async () => {
    updateNodeAction.mockImplementation(offline);
    await saveNodeChange("w1", "n1", { title: "Mine" }, { title: "Before" });
    await saveNodeChange("w1", "n1", { nodeTypeId: "cat-1" });
    await flushPendingNodeChanges("w1");
    updateNodeAction.mockReset();
    updateNodeAction.mockResolvedValueOnce(renamed).mockResolvedValueOnce({ ok: true, updatedAt: "now" });
    await flushPendingNodeChanges("w1");
    expect(refused).toEqual([expect.objectContaining({ refusal: { renamedTo: "Theirs" } })]);
    expect(updateNodeAction.mock.lastCall![0]).toMatchObject({ nodeTypeId: "cat-1" });
    expect(updateNodeAction.mock.lastCall![0]).not.toHaveProperty("title");
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });

  /** A server that keeps the Tag, and can lose its answer. */
  function serverWith(start: string) {
    const server = { title: start, loseAnswer: false };
    updateNodeAction.mockImplementation(async ({ title, expected }) => {
      if (expected?.title !== undefined && expected.title !== server.title && title !== server.title) {
        return { ok: false, reason: "changed elsewhere", renamedTo: server.title };
      }
      server.title = title;
      if (server.loseAnswer) throw new TypeError("Failed to fetch");
      return { ok: true, updatedAt: "now" };
    });
    return server;
  }

  it("is not my own Tag from a save whose answer was lost", async () => {
    const server = serverWith("Before");
    server.loseAnswer = true;
    await saveNodeChange("w1", "n1", { title: "First" }, { title: "Before" });
    server.loseAnswer = false;
    // Flushed by itself, and typed again while it waited.
    await saveNodeChange("w1", "n1", { title: "Second" }, { title: "First" });
    await flushPendingNodeChanges("w1");
    expect(server.title).toBe("Second");
    expect(refused).toEqual([]);
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });

  it("is not my own Tag from a send that a newer one joined on its way", async () => {
    const server = serverWith("Before");
    queueNodeChange("w1", "n1", { fields: { title: "First" }, base: { title: "Before" } });
    const update = async (input: Parameters<typeof updateNodeAction>[0]) => {
      if (server.title === "Before") queueNodeChange("w1", "n1", { fields: { title: "Second" }, base: { title: "First" } });
      return updateNodeAction(input);
    };
    await flushPendingNodeChanges("w1", { update, remove: deleteNodeAction });
    expect(server.title).toBe("Second");
    expect(refused).toEqual([]);
  });
});

describe("a delete kept offline", () => {
  it("goes up with how long ago it was made, and a refusal is announced", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T15:00:00.000Z"));
    deleteNodeAction.mockImplementation(offline);
    await deleteNodeKeepingOffline("w1", "n1");
    vi.setSystemTime(new Date("2026-12-02T15:05:00.000Z"));

    deleteNodeAction.mockReset();
    deleteNodeAction.mockResolvedValue({ ok: false, reason: "kept", changedSince: true });
    await flushPendingNodeChanges("w1");

    expect(deleteNodeAction).toHaveBeenCalledWith({ nodeId: "n1", queuedAgeMs: 5 * 60_000 });
    expect(refused).toEqual([expect.objectContaining({ reason: "kept", refusal: { changedSince: true } })]);
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });
});

// #612: Undo while the delete was going up brought the Node back on screen
// only; the delete landed and nothing asked for the Node back.
describe("Undo while an offline delete is going up", () => {
  async function deleteOnItsWay() {
    deleteNodeAction.mockImplementation(offline);
    await deleteNodeKeepingOffline("w1", "n1");
    await flushPendingNodeChanges("w1");
    deleteNodeAction.mockReset();
    let land!: (value: unknown) => void;
    deleteNodeAction.mockImplementation(() => new Promise((resolve) => (land = resolve)));
    const flushing = flushPendingNodeChanges("w1");
    await Promise.resolve();
    expect(deleteNodeAction).toHaveBeenCalledTimes(1);
    return { flushing, land: (value: unknown) => land(value) };
  }

  it("asks for the Node back once the delete lands", async () => {
    restoreNodeAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    const { flushing, land } = await deleteOnItsWay();

    expect(cancelQueuedDelete("w1", "n1")).toBe(true);
    land({ ok: true });
    await flushing;

    expect(restoreNodeAction).toHaveBeenCalledWith({ nodeId: "n1" });
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });

  it("keeps asking after a lost connection, and says so if the server refuses", async () => {
    restoreNodeAction.mockImplementation(offline);
    const { flushing, land } = await deleteOnItsWay();
    cancelQueuedDelete("w1", "n1");
    land({ ok: true });
    await flushing;
    expect(listPendingNodeChanges("w1")).toEqual([{ nodeId: "n1", fields: {} }]);

    restoreNodeAction.mockReset();
    restoreNodeAction.mockResolvedValue({ ok: false, reason: "Restore failed." });
    await flushPendingNodeChanges("w1");

    expect(restoreNodeAction).toHaveBeenCalledWith({ nodeId: "n1" });
    expect(refused).toEqual([expect.objectContaining({ reason: "Restore failed.", refusal: { restore: true } })]);
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });

  it("sends nothing more when the Node is deleted again before the Undo goes up", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { flushing, land } = await deleteOnItsWay();
    cancelQueuedDelete("w1", "n1");
    // The second delete carries its own, later time.
    vi.setSystemTime(Date.now() + 1500);
    expect(await deleteNodeKeepingOffline("w1", "n1")).toMatchObject({ ok: true, queued: true });
    land({ ok: true });
    await flushing;

    expect(listPendingNodeChanges("w1")).toEqual([]);
    expect(restoreNodeAction).not.toHaveBeenCalled();
    expect(deleteNodeAction).toHaveBeenCalledTimes(1);
  });

  it("deletes it again when the Undo went up and its answer was lost", async () => {
    restoreNodeAction.mockImplementation(offline);
    const { flushing, land } = await deleteOnItsWay();
    cancelQueuedDelete("w1", "n1");
    land({ ok: true });
    await flushing;

    deleteNodeAction.mockReset();
    deleteNodeAction.mockResolvedValue({ ok: true });
    restoreNodeAction.mockReset();
    expect(await deleteNodeKeepingOffline("w1", "n1")).toMatchObject({ ok: true, queued: true });
    await flushPendingNodeChanges("w1");

    expect(deleteNodeAction).toHaveBeenCalledWith({ nodeId: "n1" });
    expect(restoreNodeAction).not.toHaveBeenCalled();
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });

  it("keeps an offline move when the Node is brought back, moved, deleted and brought back again (KAL-1054)", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await restoreNodeKeepingOffline("w1", "n1");
    await saveNodeChange("w1", "n1", { xPct: 0.7513 }, { xPct: 0.7521 });
    await deleteNodeKeepingOffline("w1", "n1");
    expect(listPendingNodeChanges("w1")).toEqual([]);
    await restoreNodeKeepingOffline("w1", "n1");
    await saveNodeChange("w1", "n1", { xPct: 0.7442 }, { xPct: 0.7513 });
    vi.restoreAllMocks();

    restoreNodeAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    updateNodeAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    await flushPendingNodeChanges("w1");
    expect(updateNodeAction).toHaveBeenCalledExactlyOnceWith({ nodeId: "n1", xPct: 0.7442, expected: { xPct: 0.7521 } });
    expect(refused).toEqual([]);
  });

  it("keeps the Undo of a saved delete until the server answers", async () => {
    restoreNodeAction.mockReset();
    restoreNodeAction.mockImplementation(offline);
    expect(await restoreNodeKeepingOffline("w1", "n1")).toBe(true);
    await flushPendingNodeChanges("w1");
    expect(listPendingNodeChanges("w1")).toEqual([{ nodeId: "n1", fields: {} }]);

    restoreNodeAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    restoreNodeAction.mockClear();
    await flushPendingNodeChanges("w1");
    expect(restoreNodeAction).toHaveBeenCalledTimes(1);
    expect(listPendingNodeChanges("w1")).toEqual([]);
  });
});
