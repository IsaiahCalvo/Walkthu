// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { draftKey, readDraft, writeDraft } from "./pin-draft-persistence";
import {
  dropPendingNode,
  flushPendingNodes,
  keepPendingNode,
  listPendingNodes,
  type PendingNode,
} from "./node-outbox";

function pending(tempId: string, overrides: Partial<PendingNode> = {}): PendingNode {
  return {
    tempId,
    clientId: tempId.replace("optimistic-", ""),
    walkthroughId: "w1",
    floorId: "f1",
    pageIndex: 0,
    xPct: 0.5,
    yPct: 0.25,
    nodeTypeId: null,
    title: "Node 3",
    placedAt: "2026-11-17T02:00:00.000Z",
    ...overrides,
  };
}

function saved(id: string) {
  return {
    ok: true as const,
    node: {
      id,
      title: "Node 3",
      pageIndex: 0,
      xPct: 0.5,
      yPct: 0.25,
      floorId: "f1",
      walkthroughId: "w1",
      nodeTypeId: null,
      updatedAt: "now",
      createdDuringRecordingId: null,
    },
  };
}

describe("Nodes placed with no connection (KAL-687)", () => {
  afterEach(() => window.localStorage.clear());

  it("keeps a Node per walkthrough and forgets it on delete", () => {
    expect(keepPendingNode(pending("optimistic-aaaa1111"))).toBe(true);
    expect(keepPendingNode(pending("optimistic-bbbb2222", { walkthroughId: "w2" }))).toBe(true);
    expect(listPendingNodes("w1").map((n) => n.tempId)).toEqual(["optimistic-aaaa1111"]);
    dropPendingNode("w1", "optimistic-aaaa1111");
    expect(listPendingNodes("w1")).toEqual([]);
  });

  it("sends with its client id, moves typed words to the saved id, then forgets it", async () => {
    keepPendingNode(pending("optimistic-aaaa1111"));
    writeDraft(draftKey.node("w1", "optimistic-aaaa1111", "notes"), "under the desk");
    const create = vi.fn().mockResolvedValue(saved("real-1"));
    const onConfirmed = vi.fn();

    expect(await flushPendingNodes("w1", { create, onConfirmed, onRefused: vi.fn() })).toBe(1);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ clientId: "aaaa1111", floorId: "f1" }));
    expect(onConfirmed).toHaveBeenCalledWith(
      expect.objectContaining({ tempId: "optimistic-aaaa1111" }),
      expect.objectContaining({ id: "real-1" }),
    );
    expect(readDraft(draftKey.node("w1", "real-1", "notes"))).toBe("under the desk");
    expect(readDraft(draftKey.node("w1", "optimistic-aaaa1111", "notes"))).toBeNull();
    expect(listPendingNodes("w1")).toEqual([]);
  });

  it("keeps everything while still offline", async () => {
    keepPendingNode(pending("optimistic-aaaa1111"));
    keepPendingNode(pending("optimistic-bbbb2222"));
    const create = vi.fn().mockRejectedValue(new Error("Failed to fetch"));

    expect(await flushPendingNodes("w1", { create, onConfirmed: vi.fn(), onRefused: vi.fn() })).toBe(0);
    expect(create).toHaveBeenCalledTimes(1);
    expect(listPendingNodes("w1")).toHaveLength(2);
  });

  it("drops a refused Node and goes on to the next", async () => {
    keepPendingNode(pending("optimistic-aaaa1111"));
    keepPendingNode(pending("optimistic-bbbb2222"));
    const create = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: "Plan not found." })
      .mockResolvedValueOnce(saved("real-2"));
    const onRefused = vi.fn();

    expect(await flushPendingNodes("w1", { create, onConfirmed: vi.fn(), onRefused })).toBe(1);
    expect(onRefused).toHaveBeenCalledWith(expect.objectContaining({ tempId: "optimistic-aaaa1111" }), "Plan not found.");
    expect(listPendingNodes("w1")).toEqual([]);
  });
});
