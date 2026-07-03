// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { useEffect, type MutableRefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationHistoryAction } from "./annotation-history";
import {
  useAnnotationHistoryApply,
  type HistoryStatePrimitives,
} from "./use-annotation-history-actions";

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: vi.fn(),
  deleteAnnotationAction: vi.fn(),
  updateAnnotationAction: vi.fn(),
}));

const { createAnnotationAction, deleteAnnotationAction, updateAnnotationAction } =
  await import("@/app/actions/annotation-actions");
const createMock = vi.mocked(createAnnotationAction);
const deleteMock = vi.mocked(deleteAnnotationAction);
const updateMock = vi.mocked(updateAnnotationAction);

type ApplyApi = ReturnType<typeof useAnnotationHistoryApply>;

function record(id: string): AnnotationRecord {
  return {
    id,
    walkthrough_id: "wt-1",
    floor_id: "floor-1",
    pageIndex: 2,
    kind: "pen",
    stroke: { points: [{ xPct: 0.1, yPct: 0.1 }], color: "#000", opacity: 1, widthPx: 2 },
    updated_at: "2026-07-02T00:00:00.000Z",
  } as AnnotationRecord;
}

function makePrimitives(): HistoryStatePrimitives {
  return {
    addOptimisticAnnotation: vi.fn(),
    removeOptimisticAnnotation: vi.fn(),
    markAnnotationDeleted: vi.fn(),
    restoreAnnotationDeleted: vi.fn(),
    setAnnotationGeometry: vi.fn(),
    clearAnnotationGeometry: vi.fn(),
  };
}

function Harness({
  apiRef,
  primitives,
}: {
  apiRef: MutableRefObject<ApplyApi | null>;
  primitives: HistoryStatePrimitives;
}) {
  const apply = useAnnotationHistoryApply(primitives);
  useEffect(() => {
    apiRef.current = apply;
  });
  return null;
}

function setup() {
  const apiRef: MutableRefObject<ApplyApi | null> = { current: null };
  const primitives = makePrimitives();
  render(<Harness apiRef={apiRef} primitives={primitives} />);
  return { apiRef, primitives };
}

describe("useAnnotationHistoryApply", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    createMock.mockReset();
    deleteMock.mockReset();
    updateMock.mockReset();
    vi.restoreAllMocks();
  });

  it("restores a deleted record id-stably (create carries clientRowId)", async () => {
    createMock.mockResolvedValue({
      ok: true,
      annotation: {
        id: "a",
        walkthroughId: "wt-1",
        floorId: "floor-1",
        pageIndex: 2,
        kind: "pen",
        stroke: record("a").stroke,
        updatedAt: "2026-07-02T00:00:01.000Z",
      },
    });
    const { apiRef, primitives } = setup();
    const action: AnnotationHistoryAction = { type: "create", record: record("a") };

    let result!: { ok: boolean };
    await act(async () => {
      result = await apiRef.current!(action);
    });

    expect(result.ok).toBe(true);
    expect(primitives.restoreAnnotationDeleted).toHaveBeenCalledWith("a");
    expect(primitives.addOptimisticAnnotation).toHaveBeenCalled();
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ clientRowId: "a" }),
    );
  });

  it("rolls the optimistic revival back and reports failure when restore fails", async () => {
    createMock.mockResolvedValue({ ok: false, reason: "nope" });
    const { apiRef, primitives } = setup();

    let result!: { ok: boolean };
    await act(async () => {
      result = await apiRef.current!({ type: "create", record: record("a") });
    });

    expect(result.ok).toBe(false);
    expect(primitives.removeOptimisticAnnotation).toHaveBeenCalledWith("a");
    expect(primitives.markAnnotationDeleted).toHaveBeenCalledWith("a");
  });

  it("tombstones and deletes on a delete action, restoring on failure", async () => {
    deleteMock.mockResolvedValueOnce({ ok: true });
    const { apiRef, primitives } = setup();
    await act(async () => {
      await apiRef.current!({ type: "delete", record: record("a") });
    });
    expect(primitives.markAnnotationDeleted).toHaveBeenCalledWith("a");
    expect(deleteMock).toHaveBeenCalledWith({ annotationId: "a" });
    expect(primitives.restoreAnnotationDeleted).not.toHaveBeenCalled();

    deleteMock.mockResolvedValueOnce({ ok: false, reason: "x" });
    let result!: { ok: boolean };
    await act(async () => {
      result = await apiRef.current!({ type: "delete", record: record("b") });
    });
    expect(result.ok).toBe(false);
    expect(primitives.restoreAnnotationDeleted).toHaveBeenCalledWith("b");
  });

  it("reverts geometry on an update, rolling back to `before` on failure", async () => {
    updateMock.mockResolvedValue({ ok: false, reason: "x" });
    const { apiRef, primitives } = setup();
    const before = record("a");
    const after = { ...record("a"), updated_at: "2026-07-02T02:00:00.000Z" };

    let result!: { ok: boolean };
    await act(async () => {
      result = await apiRef.current!({ type: "update", before, after });
    });
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ annotationId: "a" }),
    );
    expect(result.ok).toBe(false);
    // Rolled back to the pre-replay geometry.
    expect(primitives.setAnnotationGeometry).toHaveBeenLastCalledWith("a", before.stroke);
  });

  it("coerces a REJECTED create into { ok: false } and rolls the revival back", async () => {
    // A network drop / aborted fetch makes the server action REJECT (not
    // resolve { ok: false }). The bridge must catch it, roll the optimistic
    // revival back, and report failure so the stack parks the command — an
    // uncaught rejection would leave the stroke revived while the DB row was
    // never restored (stack/DB divergence, audit §5.6).
    createMock.mockRejectedValue(new Error("network down"));
    const { apiRef, primitives } = setup();

    let result!: { ok: boolean };
    let threw = false;
    await act(async () => {
      try {
        result = await apiRef.current!({ type: "create", record: record("a") });
      } catch {
        threw = true;
      }
    });

    expect(threw).toBe(false);
    expect(result.ok).toBe(false);
    expect(primitives.removeOptimisticAnnotation).toHaveBeenCalledWith("a");
    expect(primitives.markAnnotationDeleted).toHaveBeenCalledWith("a");
  });

  it("coerces a REJECTED delete into { ok: false } and restores the tombstone", async () => {
    deleteMock.mockRejectedValue(new Error("network down"));
    const { apiRef, primitives } = setup();

    let result!: { ok: boolean };
    await act(async () => {
      result = await apiRef.current!({ type: "delete", record: record("a") });
    });

    expect(result.ok).toBe(false);
    expect(primitives.restoreAnnotationDeleted).toHaveBeenCalledWith("a");
  });

  it("coerces a REJECTED update into { ok: false } and rolls back to `before`", async () => {
    updateMock.mockRejectedValue(new Error("network down"));
    const { apiRef, primitives } = setup();
    const before = record("a");
    const after = { ...record("a"), updated_at: "2026-07-02T02:00:00.000Z" };

    let result!: { ok: boolean };
    await act(async () => {
      result = await apiRef.current!({ type: "update", before, after });
    });

    expect(result.ok).toBe(false);
    expect(primitives.setAnnotationGeometry).toHaveBeenLastCalledWith(
      "a",
      before.stroke,
    );
  });

  it("fails the batch when one member REJECTS but does not throw", async () => {
    // Two members succeed, one create rejects mid-flight. The batch result is
    // { ok: false } (stack parks the command) and no rejection escapes — the
    // succeeded members stay applied, and re-application converges because each
    // sub-op is idempotent server-side.
    createMock
      .mockResolvedValueOnce({
        ok: true,
        annotation: {
          id: "orig",
          walkthroughId: "wt-1",
          floorId: "floor-1",
          pageIndex: 2,
          kind: "pen",
          stroke: record("orig").stroke,
          updatedAt: "2026-07-02T00:00:01.000Z",
        },
      })
      .mockRejectedValueOnce(new Error("network down"));
    deleteMock.mockResolvedValue({ ok: true });
    const { apiRef } = setup();

    let result!: { ok: boolean };
    let threw = false;
    await act(async () => {
      try {
        result = await apiRef.current!({
          type: "batch",
          members: [
            { removed: [], added: [record("orig")] },
            { removed: [], added: [record("late")] },
            { removed: [record("frag")], added: [] },
          ],
        });
      } catch {
        threw = true;
      }
    });

    expect(threw).toBe(false);
    expect(result.ok).toBe(false);
  });

  it("replays a batch as create + delete + update members and ANDs their results", async () => {
    createMock.mockResolvedValue({
      ok: true,
      annotation: {
        id: "orig",
        walkthroughId: "wt-1",
        floorId: "floor-1",
        pageIndex: 2,
        kind: "pen",
        stroke: record("orig").stroke,
        updatedAt: "2026-07-02T00:00:01.000Z",
      },
    });
    deleteMock.mockResolvedValue({ ok: true });
    updateMock.mockResolvedValue({ ok: true, updatedAt: "2026-07-02T03:00:01.000Z" });
    const { apiRef } = setup();

    let result!: { ok: boolean };
    await act(async () => {
      result = await apiRef.current!({
        type: "batch",
        members: [
          { removed: [record("frag")], added: [record("orig")] },
          {
            updated: {
              before: record("m"),
              after: { ...record("m"), updated_at: "2026-07-02T03:00:00.000Z" },
            },
          },
        ],
      });
    });

    expect(result.ok).toBe(true);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ clientRowId: "orig" }),
    );
    expect(deleteMock).toHaveBeenCalledWith({ annotationId: "frag" });
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ annotationId: "m" }),
    );
  });
});
