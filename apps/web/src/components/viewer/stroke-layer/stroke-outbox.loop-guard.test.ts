// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  flushPendingMarkChanges,
  flushPendingMarks,
  keepPendingMark,
  keepPendingMarkChange,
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

function edit(mutationId: string): PendingMarkChange {
  return {
    mutationId,
    operations: [{ type: "update", annotationId: "a1", expectedRevision: 1, stroke: {} }],
    patches: [{ annotationId: "a1", stroke: {} as never, revision: 2 }],
  };
}

// Storage that can be read but no longer written, as when the device is full.
function freezeStorage() {
  const fail = () => {
    throw new Error("QuotaExceededError");
  };
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(fail);
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(fail);
}

describe("stroke-outbox stops when a saved item can't be taken off the device", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("sends a saved mark once, not again and again", async () => {
    keepPendingMark("w1", mark("optimistic-1"));
    freezeStorage();
    const create = vi.fn(async () => ({
      ok: true as const,
      annotation: { id: "optimistic-1-annotation" } as never,
    }));

    await flushPendingMarks("w1", { create, onSaved: vi.fn(), onRefused: vi.fn() });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("sends a saved mark edit once, not again and again", async () => {
    keepPendingMarkChange("w1", edit("m1"));
    freezeStorage();
    const mutate = vi.fn(async () => ({ ok: true as const, annotations: [] }));

    await flushPendingMarkChanges("w1", { mutate, onSaved: vi.fn(), onRefused: vi.fn() });
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});
