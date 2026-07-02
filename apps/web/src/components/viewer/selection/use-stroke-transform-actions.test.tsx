// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { useStrokeTransformActions } from "./use-stroke-transform-actions";

const updateAnnotationAction = vi.fn();

vi.mock("@/app/actions/annotation-actions", () => ({
  updateAnnotationAction: (...args: unknown[]) =>
    updateAnnotationAction(...args),
}));

function stroke(x: number): AnnotationStroke {
  return {
    points: [{ xPct: x, yPct: 0.5 }],
    color: "#000000",
    opacity: 1,
    widthPx: 2,
  };
}

describe("useStrokeTransformActions", () => {
  const setAnnotationGeometry = vi.fn();
  const clearAnnotationGeometry = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderActions() {
    return renderHook(() =>
      useStrokeTransformActions({
        setAnnotationGeometry,
        clearAnnotationGeometry,
      }),
    ).result.current;
  }

  it("applies optimistic geometry then persists each stroke", async () => {
    updateAnnotationAction.mockResolvedValue({ ok: true, updatedAt: "t" });
    const { handleTransformCommitted } = renderActions();

    await handleTransformCommitted([
      { annotationId: "a", stroke: stroke(0.1), previous: null },
      { annotationId: "b", stroke: stroke(0.2), previous: null },
    ]);

    expect(setAnnotationGeometry).toHaveBeenCalledWith("a", stroke(0.1));
    expect(setAnnotationGeometry).toHaveBeenCalledWith("b", stroke(0.2));
    expect(updateAnnotationAction).toHaveBeenCalledTimes(2);
    expect(updateAnnotationAction).toHaveBeenCalledWith({
      annotationId: "a",
      stroke: stroke(0.1),
    });
    expect(clearAnnotationGeometry).not.toHaveBeenCalled();
  });

  it("rolls back only the failed stroke to the server copy", async () => {
    updateAnnotationAction.mockImplementation(
      async ({ annotationId }: { annotationId: string }) =>
        annotationId === "b"
          ? { ok: false, reason: "denied" }
          : { ok: true, updatedAt: "t" },
    );
    const { handleTransformCommitted } = renderActions();

    await handleTransformCommitted([
      { annotationId: "a", stroke: stroke(0.1), previous: null },
      { annotationId: "b", stroke: stroke(0.2), previous: null },
    ]);

    expect(clearAnnotationGeometry).toHaveBeenCalledTimes(1);
    expect(clearAnnotationGeometry).toHaveBeenCalledWith("b");
  });

  it("rolls a failed stroke back to its previous override, not the server copy", async () => {
    updateAnnotationAction.mockResolvedValue({ ok: false, reason: "denied" });
    const { handleTransformCommitted } = renderActions();
    const previous = stroke(0.7);

    await handleTransformCommitted([
      { annotationId: "a", stroke: stroke(0.1), previous },
    ]);

    expect(clearAnnotationGeometry).not.toHaveBeenCalled();
    // First call = optimistic apply, second call = rollback to previous.
    expect(setAnnotationGeometry).toHaveBeenLastCalledWith("a", previous);
  });

  it("rolls back a stroke whose action throws instead of returning ok:false", async () => {
    updateAnnotationAction.mockRejectedValue(new Error("network down"));
    const { handleTransformCommitted } = renderActions();

    // Must resolve (not reject) — the caller fires and forgets.
    await expect(
      handleTransformCommitted([
        { annotationId: "a", stroke: stroke(0.1), previous: null },
      ]),
    ).resolves.toBeUndefined();

    expect(clearAnnotationGeometry).toHaveBeenCalledWith("a");
  });

  it("still rolls back ok:false strokes when a sibling action throws", async () => {
    updateAnnotationAction.mockImplementation(
      async ({ annotationId }: { annotationId: string }) => {
        if (annotationId === "a") throw new Error("aborted");
        return { ok: false, reason: "denied" };
      },
    );
    const { handleTransformCommitted } = renderActions();
    const previousB = stroke(0.9);

    await handleTransformCommitted([
      { annotationId: "a", stroke: stroke(0.1), previous: null },
      { annotationId: "b", stroke: stroke(0.2), previous: previousB },
    ]);

    expect(clearAnnotationGeometry).toHaveBeenCalledWith("a");
    expect(setAnnotationGeometry).toHaveBeenLastCalledWith("b", previousB);
  });

  it("does nothing for an empty batch", async () => {
    const { handleTransformCommitted } = renderActions();
    await handleTransformCommitted([]);
    expect(updateAnnotationAction).not.toHaveBeenCalled();
    expect(setAnnotationGeometry).not.toHaveBeenCalled();
  });
});
