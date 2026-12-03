// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  flushPendingMarkChanges,
  flushPendingMarks,
  keepPendingMark,
  keepPendingMarkChange,
  listPendingMarkChanges,
  listPendingMarks,
  type PendingMark,
  type PendingMarkChange,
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
      stroke: { points: [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.2, yPct: 0.2 }] } as never,
    },
    record: { id: tempId } as AnnotationRecord,
  };
}

function savedMarkResult(id: string) {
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

function edit(mutationId: string, expectedRevision: number): PendingMarkChange {
  return {
    mutationId,
    operations: [
      {
        type: "update",
        annotationId: "a1",
        expectedRevision,
        stroke: { color: `#00000${expectedRevision}` },
      },
    ],
    patches: [
      {
        annotationId: "a1",
        stroke: { color: `#00000${expectedRevision}` } as never,
        revision: expectedRevision + 1,
      },
    ],
  };
}

function savedEditResult(revision: number) {
  return {
    ok: true as const,
    annotations: [
      {
        id: "a1",
        revision,
        updatedAt: "now",
        stroke: { color: `#00000${revision - 1}` },
      },
    ],
  };
}

describe("stroke-outbox timeout retry and mid-flush drain (#611, #613)", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("keeps a mark when the save times out, so the same stroke can be sent again", async () => {
    keepPendingMark("w1", mark("optimistic-1"));
    keepPendingMark("w1", mark("optimistic-2"));
    const create = vi
      .fn()
      .mockResolvedValueOnce({ ok: false as const, reason: "Save timed out. Try again." })
      .mockResolvedValueOnce(savedMarkResult("optimistic-1-annotation"))
      .mockResolvedValueOnce(savedMarkResult("optimistic-2-annotation"));
    const onSaved = vi.fn();
    const onRefused = vi.fn();

    expect(await flushPendingMarks("w1", { create, onSaved, onRefused })).toBe(0);
    expect(onRefused).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    expect(listPendingMarks("w1").map((m) => m.tempId)).toEqual(["optimistic-1", "optimistic-2"]);

    // Retry resends the same annotationId and mutationId, then continues to the second mark.
    expect(await flushPendingMarks("w1", { create, onSaved, onRefused })).toBe(2);
    expect(create).toHaveBeenCalledTimes(3);
    expect(create.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        annotationId: "optimistic-1-annotation",
        mutationId: "optimistic-1-mutation",
      }),
    );
    expect(listPendingMarks("w1")).toEqual([]);
  });

  it("keeps a mark edit when the save times out, so it can be sent again", async () => {
    keepPendingMarkChange("w1", edit("m1", 5));
    keepPendingMarkChange("w1", edit("m2", 6));
    const mutate = vi
      .fn()
      .mockResolvedValueOnce({ ok: false as const, reason: "Save timed out. Try again." })
      .mockResolvedValueOnce(savedEditResult(6))
      .mockResolvedValueOnce(savedEditResult(7));
    const onSaved = vi.fn();
    const onRefused = vi.fn();

    expect(await flushPendingMarkChanges("w1", { mutate, onSaved, onRefused })).toBe(0);
    expect(onRefused).not.toHaveBeenCalled();
    // Must not send m2 with expectedRevision 6 when m1 timed out.
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(listPendingMarkChanges("w1").map((c) => c.mutationId)).toEqual(["m1", "m2"]);

    // Retry replays m1 with the exact same mutationId, then sends m2 in order.
    expect(await flushPendingMarkChanges("w1", { mutate, onSaved, onRefused })).toBe(2);
    expect(mutate).toHaveBeenCalledTimes(3);
    expect(mutate.mock.calls[1]?.[0]).toEqual(expect.objectContaining({ mutationId: "m1" }));
    expect(mutate.mock.calls[2]?.[0]).toEqual(expect.objectContaining({ mutationId: "m2" }));
    expect(listPendingMarkChanges("w1")).toEqual([]);
  });

  it("sends a mark edit that was queued while an earlier one was still uploading", async () => {
    keepPendingMarkChange("w1", edit("m1", 5));
    let finishFirst!: (value: ReturnType<typeof savedEditResult>) => void;
    const mutate = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<ReturnType<typeof savedEditResult>>((resolve) => {
            finishFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(savedEditResult(7));
    const onSaved = vi.fn();
    const onRefused = vi.fn();
    const env = { mutate, onSaved, onRefused };

    const firstFlush = flushPendingMarkChanges("w1", env);
    expect(mutate).toHaveBeenCalledTimes(1);

    // Queue a second edit while m1 is still uploading and trigger flush.
    keepPendingMarkChange("w1", edit("m2", 6));
    const secondFlush = flushPendingMarkChanges("w1", env);

    finishFirst(savedEditResult(6));
    const [count1, count2] = await Promise.all([firstFlush, secondFlush]);

    expect(mutate).toHaveBeenCalledTimes(2);
    expect(mutate.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ mutationId: "m1" }));
    expect(mutate.mock.calls[1]?.[0]).toEqual(expect.objectContaining({ mutationId: "m2" }));
    expect(count1).toBe(2);
    expect(count2).toBe(2);
    expect(onSaved).toHaveBeenCalledTimes(2);
    expect(onRefused).not.toHaveBeenCalled();
    expect(listPendingMarkChanges("w1")).toEqual([]);
  });

  it("sends a new mark that was queued while an earlier offline mark was still uploading", async () => {
    keepPendingMark("w1", mark("optimistic-1"));
    let finishFirst!: (value: ReturnType<typeof savedMarkResult>) => void;
    const create = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<ReturnType<typeof savedMarkResult>>((resolve) => {
            finishFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(savedMarkResult("optimistic-2-annotation"));
    const onSaved = vi.fn();
    const onRefused = vi.fn();
    const env = { create, onSaved, onRefused };

    const firstFlush = flushPendingMarks("w1", env);
    expect(create).toHaveBeenCalledTimes(1);

    keepPendingMark("w1", mark("optimistic-2"));
    const secondFlush = flushPendingMarks("w1", env);

    finishFirst(savedMarkResult("optimistic-1-annotation"));
    await Promise.all([firstFlush, secondFlush]);

    expect(create).toHaveBeenCalledTimes(2);
    expect(listPendingMarks("w1")).toEqual([]);
  });
});
