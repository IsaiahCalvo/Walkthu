// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  dropPendingMark,
  flushPendingMarks,
  countMarksToSend,
  isMarkOnItsWay,
  isPendingMarkId,
  keepPendingMark,
  listPendingMarkChanges,
  listPendingMarks,
  takeOffPendingMark,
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

it("takes changes to a mark that waits here, not to one on its way", () => {
  expect(isMarkOnItsWay("optimistic-w")).toBe(true);
  keepPendingMark("w1", mark("optimistic-w"));
  expect(isMarkOnItsWay("optimistic-w")).toBe(false);
  dropPendingMark("w1", "optimistic-w");
  expect(isMarkOnItsWay("optimistic-w")).toBe(true);
  expect(isMarkOnItsWay("8b25b11d-6f39-4a11-8111-111111111111")).toBe(false);
});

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

  it("takes a mark off the server too when its first save may have landed", async () => {
    keepPendingMark("w1", { ...mark("optimistic-1"), maybeSent: true });
    takeOffPendingMark("w1", "optimistic-1");
    expect(listPendingMarks("w1")).toEqual([]);
    expect(countMarksToSend("w1")).toBe(1);

    const env = {
      create: vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(savedResult("a-1")),
      onSaved: vi.fn(),
      onRefused: vi.fn(),
      onTakenOff: vi.fn(),
    };
    await flushPendingMarks("w1", env);
    expect(countMarksToSend("w1")).toBe(1);
    await flushPendingMarks("w1", env);

    expect(env.create.mock.calls[1]![0].mutationId).toBe("optimistic-1-mutation");
    expect(env.onSaved).not.toHaveBeenCalled();
    expect(env.onTakenOff).toHaveBeenCalledTimes(1);
    expect(countMarksToSend("w1")).toBe(0);
    expect(listPendingMarkChanges("w1").map((change) => change.operations)).toEqual([
      [{ type: "delete", annotationId: "a-1", expectedRevision: 1 }],
    ]);
  });

  it("forgets a mark that never went out, and keeps one brought back while its delete was on the way", async () => {
    keepPendingMark("w1", mark("optimistic-1"));
    takeOffPendingMark("w1", "optimistic-1");
    expect(countMarksToSend("w1")).toBe(0);

    const drawn = { ...mark("optimistic-2"), maybeSent: true as const };
    keepPendingMark("w1", drawn);
    takeOffPendingMark("w1", "optimistic-2");
    const onSaved = vi.fn();
    await flushPendingMarks("w1", {
      create: vi.fn(async () => {
        keepPendingMark("w1", drawn);
        return savedResult("a-2");
      }),
      onSaved,
      onRefused: vi.fn(),
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(listPendingMarkChanges("w1")).toEqual([]);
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
