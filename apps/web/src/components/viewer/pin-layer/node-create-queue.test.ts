// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isUnreachable } from "@/lib/server-reach";
import { createNodeInTurn, NODE_CREATE_TURN_MS } from "./node-create-queue";
import { flushPendingNodes, keepPendingNode, listPendingNodes, removePendingNodeRecord } from "./node-outbox";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The server as it is: looks for the client id, then saves a moment later. */
function server() {
  const rows: Array<{ id: string; clientId: string; title: string }> = [];
  const create = async (input: { clientId?: string }) => {
    const clientId = input.clientId!;
    let row = rows.find((entry) => entry.clientId === clientId);
    const title = `Node ${rows.length + 1}`;
    await settle();
    if (!row) {
      row = { id: `real-${rows.length + 1}`, clientId, title };
      rows.push(row);
    }
    return {
      ok: true as const,
      node: {
        ...row,
        pageIndex: 0,
        xPct: 0.5,
        yPct: 0.5,
        floorId: "f1",
        walkthroughId: "w1",
        nodeTypeId: null,
        updatedAt: "now",
        createdDuringRecordingId: null,
      },
    };
  };
  return { rows, create };
}

describe("new Nodes are sent one at a time", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.useRealTimers());

  it("a resend while the first send is on its way makes no second Node (#1159)", async () => {
    const { rows, create } = server();
    keepPendingNode({
      tempId: "optimistic-aaaa1111",
      clientId: "aaaa1111",
      walkthroughId: "w1",
      floorId: "f1",
      pageIndex: 0,
      xPct: 0.5,
      yPct: 0.5,
      nodeTypeId: null,
      title: "Node 1",
      placedAt: "2026-12-22T00:00:00.000Z",
    });
    const placed = createNodeInTurn("w1", () => create({ clientId: "aaaa1111" })).then((result) => {
      if (result.ok) removePendingNodeRecord("w1", "optimistic-aaaa1111");
    });
    const resent = flushPendingNodes("w1", { create, onConfirmed: vi.fn(), onRefused: vi.fn() });
    await Promise.all([placed, resent]);
    expect(rows).toHaveLength(1);
    expect(listPendingNodes("w1")).toEqual([]);
  });

  it("Nodes placed quickly each get their own name (#724)", async () => {
    const { rows, create } = server();
    await Promise.all(["aaaa1111", "bbbb2222", "cccc3333"].map((clientId) => createNodeInTurn("w1", () => create({ clientId }))));
    expect(rows.map((row) => row.title)).toEqual(["Node 1", "Node 2", "Node 3"]);
    expect(rows.map((row) => row.clientId)).toEqual(["aaaa1111", "bbbb2222", "cccc3333"]);
  });

  it("a send that fails or never answers lets the next one go", async () => {
    vi.useFakeTimers();
    const failed = createNodeInTurn("w1", () => Promise.reject(new Error("Failed to fetch"))).catch(() => "failed");
    const hung = createNodeInTurn("w1", () => new Promise<never>(() => {}));
    const next = createNodeInTurn("w1", async () => "sent");
    expect(await failed).toBe("failed");
    await vi.advanceTimersByTimeAsync(NODE_CREATE_TURN_MS);
    expect(isUnreachable(await hung)).toBe(true);
    expect(await next).toBe("sent");
  });

  it("shares the line with other tabs through a browser lock", async () => {
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => run());
    vi.stubGlobal("navigator", Object.assign(Object.create(window.navigator), { locks: { request } }));
    expect(await createNodeInTurn("w1", async () => "sent")).toBe("sent");
    expect(request).toHaveBeenCalledWith("walkthru-node-create:w1", expect.any(Function));
    vi.unstubAllGlobals();
  });
});
