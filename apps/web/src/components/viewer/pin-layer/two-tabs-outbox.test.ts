// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/node-actions", () => ({
  createNodeAction: vi.fn(),
  updateNodeAction: vi.fn(),
  deleteNodeAction: vi.fn(),
  restoreNodeAction: vi.fn(),
}));

import { BUSY } from "@/lib/one-sender";
import {
  flushPendingNodeChanges,
  listPendingNodeChanges,
  queueNodeChange,
} from "./node-change-outbox";
import {
  flushPendingNodes,
  keepPendingNode,
  listPendingNodes,
  pendingNodeGoneInOtherTab,
  sendPendingNode,
  type PendingNode,
} from "./node-outbox";
import { keepPendingMark, listPendingMarks, type PendingMark } from "../stroke-layer/stroke-outbox";

const W = "walk-1";

function node(n: number): PendingNode {
  return {
    tempId: `optimistic-${n}`,
    clientId: `client-id-${n}`,
    walkthroughId: W,
    floorId: "f1",
    pageIndex: 0,
    xPct: 0.1,
    yPct: 0.1,
    nodeTypeId: null,
    title: `Node ${n}`,
    placedAt: "2026-12-22T00:00:00.000Z",
  };
}

/**
 * The other tab writes after this tab has read the queue and before it writes
 * back: the first `setItem` of this tab lets the other one go first.
 */
function otherTabWritesFirst(write: () => void) {
  const real = Storage.prototype.setItem;
  let done = false;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (!done) {
      done = true;
      write();
    }
    real.call(this, key, value);
  });
}

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

// #816: both tabs read the queue, then both wrote all of it back.
describe("two tabs keeping changes at the same moment", () => {
  it("keeps the Nodes placed in both", () => {
    otherTabWritesFirst(() => keepPendingNode(node(2)));
    keepPendingNode(node(1));
    expect(listPendingNodes(W).map((row) => row.clientId).sort()).toEqual(["client-id-1", "client-id-2"]);
  });

  it("keeps the changes to different Nodes from both", () => {
    otherTabWritesFirst(() => queueNodeChange(W, "n2", { fields: { xPct: 0.9 } }));
    queueNodeChange(W, "n1", { fields: { xPct: 0.1 } });
    expect(listPendingNodeChanges(W).map((row) => row.nodeId).sort()).toEqual(["n1", "n2"]);
  });

  it("keeps the marks drawn in both", () => {
    const mark = (id: string) =>
      ({ tempId: id, input: { annotationId: id, mutationId: id }, record: { id } }) as unknown as PendingMark;
    otherTabWritesFirst(() => keepPendingMark(W, mark("b")));
    keepPendingMark(W, mark("a"));
    expect(listPendingMarks(W).map((row) => row.tempId).sort()).toEqual(["a", "b"]);
  });

  it("still sends what an older version left in the shared queue, oldest first", () => {
    window.localStorage.setItem(`walkthru:pending-nodes:${W}`, JSON.stringify([node(1), node(2)]));
    keepPendingNode(node(3));
    expect(listPendingNodes(W).map((row) => row.tempId)).toEqual(["optimistic-1", "optimistic-2", "optimistic-3"]);
    expect(window.localStorage.getItem(`walkthru:pending-nodes:${W}`)).toBeNull();
  });
});

// #1159: a Node is kept on the device before its save goes out. The retry
// timer (or the window's focus) sent it a second time while the first save was
// on its way, and the server made two Nodes on one spot.
describe("one Node, one save at a time", () => {
  it("the retry leaves a Node alone while its first save is on its way", async () => {
    keepPendingNode(node(1));
    let land!: (value: unknown) => void;
    const first = sendPendingNode("client-id-1", () => new Promise((resolve) => (land = resolve)));

    const create = vi.fn();
    expect(await flushPendingNodes(W, { create, onConfirmed: vi.fn(), onRefused: vi.fn() })).toBe(0);
    expect(create).not.toHaveBeenCalled();
    expect(listPendingNodes(W)).toHaveLength(1);

    land("landed");
    expect(await first).toBe("landed");
  });

  it("asks the browser's lock, so another tab leaves it alone too", async () => {
    const held = new Set<string>();
    const request = vi.fn(async (name: string, _options: unknown, run: (lock: unknown) => Promise<unknown>) =>
      run(held.has(name) ? null : { name }),
    );
    vi.stubGlobal("navigator", { onLine: true, locks: { request } });
    try {
      held.add("walkthru-send:node:client-id-1");
      expect(await sendPendingNode("client-id-1", async () => "sent")).toBe(BUSY);
      held.clear();
      expect(await sendPendingNode("client-id-1", async () => "sent")).toBe("sent");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("an answer that never came", () => {
  const spot = (xPct: number) => ({ pageIndex: 0, xPct, yPct: 0.5, floorId: "f1" });

  it("a session that ended keeps the change on the device", async () => {
    // action-client.ts opens the sign-in page and hands back nothing.
    queueNodeChange(W, "n1", { fields: { location: "Lobby" } });
    const update = vi.fn().mockResolvedValue(undefined);
    await flushPendingNodeChanges(W, { update, remove: vi.fn() });
    expect(listPendingNodeChanges(W)).toEqual([{ nodeId: "n1", fields: { location: "Lobby" } }]);
  });

  it("this device's own move is not called a move made on another one", async () => {
    let at = 0.1;
    const refused = vi.fn();
    const update = vi.fn(async (input: { xPct?: number; expected?: { xPct?: number } }) => {
      if (input.expected?.xPct !== undefined && input.expected.xPct !== at) {
        return { ok: false as const, reason: "moved elsewhere", movedTo: spot(at) };
      }
      if (input.xPct !== undefined) at = input.xPct;
      return { ok: true as const, updatedAt: "now" };
    });
    // Sent, landed, and the connection dropped before the answer.
    queueNodeChange(W, "n1", { fields: spot(0.2), base: { xPct: 0.1 } });
    await flushPendingNodeChanges(W, {
      update: async (input) => {
        await update(input);
        throw new TypeError("Failed to fetch");
      },
      remove: vi.fn(),
    });
    expect(at).toBe(0.2);
    // Moved again before it is tried once more.
    queueNodeChange(W, "n1", { fields: spot(0.3) });
    await flushPendingNodeChanges(W, { update, remove: vi.fn(), onRefused: refused });
    expect(refused).not.toHaveBeenCalled();
    expect(at).toBe(0.3);
    expect(listPendingNodeChanges(W)).toEqual([]);
  });

  it("a move really made on another device still wins", async () => {
    const refused = vi.fn();
    queueNodeChange(W, "n1", { fields: spot(0.2), base: { xPct: 0.1 }, sentTo: spot(0.2) });
    const update = vi.fn().mockResolvedValue({ ok: false, reason: "moved elsewhere", movedTo: spot(0.8) });
    await flushPendingNodeChanges(W, { update, remove: vi.fn(), onRefused: refused });
    expect(refused).toHaveBeenCalledTimes(1);
    expect(listPendingNodeChanges(W)).toEqual([]);
  });
});

it("says which Node another tab sent, and nothing for one it only kept", () => {
  keepPendingNode(node(1));
  const key = Object.keys(window.localStorage).find((name) => name.includes("optimistic-1"))!;
  expect(pendingNodeGoneInOtherTab(W, new StorageEvent("storage", { key, newValue: null }))).toBe("optimistic-1");
  expect(pendingNodeGoneInOtherTab(W, new StorageEvent("storage", { key, newValue: "{}" }))).toBeNull();
  expect(pendingNodeGoneInOtherTab("walk-2", new StorageEvent("storage", { key, newValue: null }))).toBeNull();
});

it("a send that never answers is tried again later instead of blocking the rest", async () => {
  vi.useFakeTimers();
  queueNodeChange(W, "n1", { fields: { xPct: 0.1 } });
  const run = flushPendingNodeChanges(W, { update: vi.fn(() => new Promise<never>(() => {})), remove: vi.fn() });
  await vi.advanceTimersByTimeAsync(31_000);
  expect(await run).toBe(0);
  expect(listPendingNodeChanges(W)).toHaveLength(1);
  vi.useRealTimers();
});
