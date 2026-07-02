// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { useEffect, type MutableRefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EraseAnnotationStrokesInput,
  EraseAnnotationStrokesResult,
} from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  useStrokeAnnotationActions,
  type StrokeErasure,
} from "./use-stroke-annotation-actions";

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: vi.fn(),
  deleteAnnotationAction: vi.fn(),
  eraseAnnotationStrokesAction: vi.fn(),
}));

const { eraseAnnotationStrokesAction } = await import(
  "@/app/actions/annotation-actions"
);
const eraseActionMock = vi.mocked(eraseAnnotationStrokesAction);

type ActionsApi = ReturnType<typeof useStrokeAnnotationActions>;

function makeCallbacks() {
  return {
    addOptimisticAnnotation: vi.fn(),
    replaceOptimisticAnnotation: vi.fn(),
    removeOptimisticAnnotation: vi.fn(),
    markAnnotationDeleted: vi.fn(),
    restoreAnnotationDeleted: vi.fn(),
  };
}

function Harness({
  apiRef,
  callbacks,
}: {
  apiRef: MutableRefObject<ActionsApi | null>;
  callbacks: ReturnType<typeof makeCallbacks>;
}) {
  const actions = useStrokeAnnotationActions({
    walkthroughId: "walkthrough-1",
    ...callbacks,
  });
  useEffect(() => {
    apiRef.current = actions;
  });
  return null;
}

function setupHarness() {
  const apiRef: MutableRefObject<ActionsApi | null> = { current: null };
  const callbacks = makeCallbacks();
  render(<Harness apiRef={apiRef} callbacks={callbacks} />);
  return { apiRef, callbacks };
}

function makeErasure(id: string): StrokeErasure {
  const annotation: AnnotationRecord = {
    id,
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-a",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [
        { xPct: 0.1, yPct: 0.2 },
        { xPct: 0.9, yPct: 0.2 },
      ],
      color: "#000000",
      opacity: 1,
      widthPx: 4,
    },
    updated_at: "2026-07-01T00:00:00.000Z",
  };
  return { annotation, fragments: [] };
}

function okResultFor(
  input: EraseAnnotationStrokesInput,
): EraseAnnotationStrokesResult {
  return {
    ok: true,
    results: input.erasures.map((erasure) => ({
      annotationId: erasure.annotationId,
      status: "replaced" as const,
      fragments: [],
    })),
  };
}

describe("useStrokeAnnotationActions handleEraseCommitted", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    eraseActionMock.mockReset();
    vi.restoreAllMocks();
  });

  it("splits a sweep past the server's per-call cap into sequential chunks", async () => {
    const { apiRef, callbacks } = setupHarness();
    eraseActionMock.mockImplementation(async (input) => okResultFor(input));

    const erasures = Array.from({ length: 101 }, (_, i) =>
      makeErasure(`server-${i + 1}`),
    );
    await act(async () => {
      await apiRef.current!.handleEraseCommitted(erasures);
    });

    expect(eraseActionMock).toHaveBeenCalledTimes(2);
    expect(eraseActionMock.mock.calls[0]![0].erasures).toHaveLength(100);
    expect(eraseActionMock.mock.calls[1]![0].erasures).toHaveLength(1);
    expect(eraseActionMock.mock.calls[1]![0].erasures[0]!.annotationId).toBe(
      "server-101",
    );
    // Every stroke tombstoned optimistically, none rolled back.
    expect(callbacks.markAnnotationDeleted).toHaveBeenCalledTimes(101);
    expect(callbacks.restoreAnnotationDeleted).not.toHaveBeenCalled();
  });

  it("rolls back only the failed chunk, keeping erasures from chunks that succeeded", async () => {
    const { apiRef, callbacks } = setupHarness();
    eraseActionMock
      .mockImplementationOnce(async () => ({ ok: false, reason: "boom" }))
      .mockImplementation(async (input) => okResultFor(input));

    const erasures = Array.from({ length: 150 }, (_, i) =>
      makeErasure(`server-${i + 1}`),
    );
    await act(async () => {
      await apiRef.current!.handleEraseCommitted(erasures);
    });

    expect(eraseActionMock).toHaveBeenCalledTimes(2);
    // First chunk (server-1..server-100) failed → restored; second chunk
    // (server-101..server-150) landed → stays erased.
    const restored = callbacks.restoreAnnotationDeleted.mock.calls.map(
      (call) => call[0],
    );
    expect(restored).toHaveLength(100);
    expect(restored).toContain("server-1");
    expect(restored).toContain("server-100");
    expect(restored).not.toContain("server-101");
    expect(restored).not.toContain("server-150");
  });

  it("keeps the tombstone and drops fragments for strokes the server reports missing", async () => {
    const { apiRef, callbacks } = setupHarness();
    eraseActionMock.mockImplementation(async (input) => ({
      ok: true,
      results: input.erasures.map((erasure) => ({
        annotationId: erasure.annotationId,
        status: "missing" as const,
        fragments: [],
      })),
    }));

    await act(async () => {
      await apiRef.current!.handleEraseCommitted([makeErasure("server-1")]);
    });

    expect(callbacks.markAnnotationDeleted).toHaveBeenCalledWith("server-1");
    expect(callbacks.restoreAnnotationDeleted).not.toHaveBeenCalled();
  });
});
