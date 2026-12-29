// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  dropPendingMark,
  flushPendingMarks,
  isPendingMarkId,
  keepPendingMark,
  listPendingMarks,
  type PendingMark,
} from "./stroke-outbox";

function mark(tempId: string): PendingMark {
  return {
    tempId,
    input: {
      annotationId: `${tempId}-annotation`,
      mutationId: `${tempId}-mutation`,
      walkthroughId: "w1",
      floorId: "f1",
      pageIndex: 0,
      kind: "pen",
      stroke: { points: [[0.1, 0.1], [0.2, 0.2]] } as never,
    },
    record: { id: tempId } as AnnotationRecord,
  };
}

function savedResult(id: string) {
  return {
    ok: true as const,
    annotation: {
      id,
      walkthroughId: "w1",
      floorId: "f1",
      pageIndex: 0,
      kind: "pen" as const,
      stroke: {} as never,
      revision: 1,
      updatedAt: "now",
    },
  };
}

describe("marks drawn with no connection (KAL-687)", () => {
  afterEach(() => window.localStorage.clear());

  it("keeps a mark and forgets it on delete", () => {
    expect(keepPendingMark("w1", mark("optimistic-1"))).toBe(true);
    expect(isPendingMarkId("w1", "optimistic-1")).toBe(true);
    expect(isPendingMarkId("w2", "optimistic-1")).toBe(false);
    dropPendingMark("w1", "optimistic-1");
    expect(listPendingMarks("w1")).toEqual([]);
  });

  it("sends the same ids it was drawn with, then forgets it", async () => {
    keepPendingMark("w1", mark("optimistic-1"));
    const create = vi.fn().mockResolvedValue(savedResult("a-1"));
    const onSaved = vi.fn();

    expect(await flushPendingMarks("w1", { create, onSaved, onRefused: vi.fn() })).toBe(1);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ annotationId: "optimistic-1-annotation", mutationId: "optimistic-1-mutation" }),
    );
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ tempId: "optimistic-1" }), expect.objectContaining({ id: "a-1" }));
    expect(listPendingMarks("w1")).toEqual([]);
  });

  it("keeps every mark while still offline", async () => {
    keepPendingMark("w1", mark("optimistic-1"));
    keepPendingMark("w1", mark("optimistic-2"));
    const create = vi.fn().mockRejectedValue(new Error("Failed to fetch"));

    expect(await flushPendingMarks("w1", { create, onSaved: vi.fn(), onRefused: vi.fn() })).toBe(0);
    expect(create).toHaveBeenCalledTimes(1);
    expect(listPendingMarks("w1")).toHaveLength(2);
  });

  it("tries again when it was asked while the lost try was still out", async () => {
    keepPendingMark("w1", mark("optimistic-1"));
    let lose = (_: Error) => {};
    const create = vi.fn()
      .mockImplementationOnce(() => new Promise((_, reject) => { lose = reject; }))
      .mockResolvedValue(savedResult("a-1"));
    const env = { create, onSaved: vi.fn(), onRefused: vi.fn() };
    const first = flushPendingMarks("w1", env);
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    void flushPendingMarks("w1", env); // the connection is back
    lose(new TypeError("Failed to fetch"));
    expect(await first).toBe(1);
    expect(listPendingMarks("w1")).toEqual([]);
  });

  it("drops a refused mark and goes on", async () => {
    keepPendingMark("w1", mark("optimistic-1"));
    keepPendingMark("w1", mark("optimistic-2"));
    const create = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: "Plan not found." })
      .mockResolvedValueOnce(savedResult("a-2"));
    const onRefused = vi.fn();

    expect(await flushPendingMarks("w1", { create, onSaved: vi.fn(), onRefused })).toBe(1);
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(listPendingMarks("w1")).toEqual([]);
  });
});
