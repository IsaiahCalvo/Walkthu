// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import {
  useEffect,
  useRef,
  type MutableRefObject,
  type PointerEvent,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { StrokePoint } from "./stroke-path";
import type { EraserMode } from "./stroke-style-store";
import { useEraserDrag, type EraserPreview } from "./use-eraser-drag";
import type { StrokeErasure } from "./use-stroke-annotation-actions";

const PAGE = 1000;

type EraserApi = ReturnType<typeof useEraserDrag>;

function Harness({
  annotations,
  mode,
  radiusPx,
  onCommit,
  apiRef,
}: {
  annotations: AnnotationRecord[];
  mode: EraserMode;
  radiusPx: number;
  onCommit: (erasures: StrokeErasure[]) => void;
  apiRef: MutableRefObject<EraserApi | null>;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  // Percent conversion decoupled from jsdom layout: the harness fixes the
  // page at 1000x1000 so clientX/clientY map 1:1 to page pixels.
  const eventToPercent = (
    e: PointerEvent<SVGSVGElement>,
  ): StrokePoint | null => ({ xPct: e.clientX / PAGE, yPct: e.clientY / PAGE });
  const eraser = useEraserDrag({
    enabled: true,
    mode,
    radiusPx,
    annotations,
    svgRef,
    eventToPercent,
    onCommit,
  });
  useEffect(() => {
    apiRef.current = eraser;
  });
  return <svg data-testid="eraser-svg" ref={svgRef} />;
}

function makeStroke(id: string, yPct: number): AnnotationRecord {
  return {
    id,
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-a",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [
        { xPct: 0.1, yPct },
        { xPct: 0.9, yPct },
      ],
      color: "#000000",
      opacity: 1,
      widthPx: 4,
    },
    updated_at: "2026-07-01T00:00:00.000Z",
  };
}

// A rect shape whose top edge sits at yPct=0.2 (so a drag at y=200 crosses
// its border). Anchors are the 4 frame corners; persists under kind='pen'.
function makeRectShape(id: string): AnnotationRecord {
  return {
    id,
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-a",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [
        { xPct: 0.2, yPct: 0.2 },
        { xPct: 0.8, yPct: 0.2 },
        { xPct: 0.8, yPct: 0.6 },
        { xPct: 0.2, yPct: 0.6 },
      ],
      color: "#000000",
      opacity: 1,
      widthPx: 4,
      shape: { kind: "rect" },
    } as AnnotationRecord["stroke"],
    updated_at: "2026-07-01T00:00:00.000Z",
  };
}

function pointerEvent(
  pointerId: number,
  clientX: number,
  clientY: number,
): PointerEvent<SVGSVGElement> {
  return {
    pointerId,
    clientX,
    clientY,
    preventDefault: () => {},
    currentTarget: {
      setPointerCapture: () => {},
      releasePointerCapture: () => {},
    },
  } as unknown as PointerEvent<SVGSVGElement>;
}

async function flushPreview() {
  // The hook recomputes on the (stubbed, microtask-based) animation frame.
  await act(async () => {});
}

function setupHarness(
  mode: EraserMode,
  radiusPx = 30,
  annotations: AnnotationRecord[] = [makeStroke("a1", 0.2), makeStroke("a2", 0.8)],
) {
  const api: MutableRefObject<EraserApi | null> = { current: null };
  const onCommit = vi.fn<(erasures: StrokeErasure[]) => void>();
  const utils = render(
    <Harness
      annotations={annotations}
      mode={mode}
      radiusPx={radiusPx}
      onCommit={onCommit}
      apiRef={api}
    />,
  );
  const svg = utils.getByTestId("eraser-svg");
  // jsdom has no layout; pin the SVG's user-unit size to the harness page.
  Object.defineProperty(svg, "clientWidth", { value: PAGE });
  Object.defineProperty(svg, "clientHeight", { value: PAGE });
  const setAnnotations = (next: AnnotationRecord[]) =>
    utils.rerender(
      <Harness
        annotations={next}
        mode={mode}
        radiusPx={radiusPx}
        onCommit={onCommit}
        apiRef={api}
      />,
    );
  return { api, onCommit, setAnnotations };
}

describe("useEraserDrag", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "requestAnimationFrame",
      (cb: FrameRequestCallback): number => {
        queueMicrotask(() => cb(0));
        return 1;
      },
    );
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("partial mode: previews live fragments and commits one batched erasure on pointer-up", async () => {
    const { api, onCommit } = setupHarness("partial");

    // Drag straight through stroke a1 (y = 200) without nearing a2 (y = 800).
    act(() => {
      api.current!.handleEraserPointerDown(pointerEvent(1, 480, 200));
    });
    await flushPreview();
    act(() => {
      api.current!.handleEraserPointerMove(pointerEvent(1, 520, 200));
    });
    await flushPreview();

    const preview: EraserPreview = api.current!.preview;
    expect(preview.has("a2")).toBe(false);
    const fragments = preview.get("a1");
    expect(Array.isArray(fragments)).toBe(true);
    expect((fragments ?? []).length).toBe(2);
    for (const fragment of fragments ?? []) {
      expect(fragment.outline?.rings.length).toBeGreaterThan(0);
      expect(fragment.color).toBe("#000000");
      expect(fragment.widthPx).toBe(4);
    }

    act(() => {
      api.current!.handleEraserPointerUp(pointerEvent(1, 520, 200));
    });

    expect(onCommit).toHaveBeenCalledTimes(1);
    const erasures = onCommit.mock.calls[0]![0];
    expect(erasures).toHaveLength(1);
    expect(erasures[0]!.annotation.id).toBe("a1");
    expect(erasures[0]!.fragments).toHaveLength(2);
    // Preview clears after the sweep is handed off.
    expect(api.current!.preview.size).toBe(0);
  });

  it("entire mode: a touched stroke is fully removed (no fragments)", async () => {
    const { api, onCommit } = setupHarness("entire");

    act(() => {
      api.current!.handleEraserPointerDown(pointerEvent(1, 500, 200));
    });
    await flushPreview();
    expect(api.current!.preview.get("a1")).toBeNull();

    act(() => {
      api.current!.handleEraserPointerUp(pointerEvent(1, 500, 200));
    });

    expect(onCommit).toHaveBeenCalledTimes(1);
    const erasures = onCommit.mock.calls[0]![0];
    expect(erasures).toHaveLength(1);
    expect(erasures[0]!.annotation.id).toBe("a1");
    expect(erasures[0]!.fragments).toEqual([]);
  });

  it("erases a shape whole even in partial mode (no cookie-cutter fragments)", async () => {
    const { api, onCommit } = setupHarness("partial", 30, [makeRectShape("rect1")]);

    // Touch the rect's top border (y = 200) — a shape erases whole regardless
    // of partial mode, so the preview entry is null (fully gone).
    act(() => {
      api.current!.handleEraserPointerDown(pointerEvent(1, 500, 200));
    });
    await flushPreview();
    expect(api.current!.preview.get("rect1")).toBeNull();

    act(() => {
      api.current!.handleEraserPointerUp(pointerEvent(1, 500, 200));
    });

    expect(onCommit).toHaveBeenCalledTimes(1);
    const erasures = onCommit.mock.calls[0]![0];
    expect(erasures).toHaveLength(1);
    expect(erasures[0]!.annotation.id).toBe("rect1");
    // Whole erase → no surviving fragments.
    expect(erasures[0]!.fragments).toEqual([]);
  });

  it("leaves a shape untouched when the sweep misses its border interior", async () => {
    // Drag through the rect's hollow center (y = 400 is between the top edge
    // at 200 and bottom edge at 600) — the border isn't touched, so no erase.
    const { api, onCommit } = setupHarness("partial", 12, [makeRectShape("rect1")]);

    act(() => {
      api.current!.handleEraserPointerDown(pointerEvent(1, 500, 400));
    });
    await flushPreview();
    expect(api.current!.preview.has("rect1")).toBe(false);

    act(() => {
      api.current!.handleEraserPointerUp(pointerEvent(1, 500, 400));
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("commits nothing when the sweep touched no strokes", async () => {
    const { api, onCommit } = setupHarness("partial");

    act(() => {
      api.current!.handleEraserPointerDown(pointerEvent(1, 500, 500));
    });
    await flushPreview();
    act(() => {
      api.current!.handleEraserPointerUp(pointerEvent(1, 500, 500));
    });

    expect(onCommit).not.toHaveBeenCalled();
  });

  it("re-keys the preview when a temp→server id swap lands mid-drag and commits under the server id", async () => {
    // A just-drawn stroke starts optimistic; its create round-trip can land
    // mid-sweep and re-render the identical ink under the server id.
    const { api, onCommit, setAnnotations } = setupHarness("partial", 30, [
      makeStroke("optimistic-a1", 0.2),
      makeStroke("a2", 0.8),
    ]);

    act(() => {
      api.current!.handleEraserPointerDown(pointerEvent(1, 480, 200));
    });
    await flushPreview();
    act(() => {
      api.current!.handleEraserPointerMove(pointerEvent(1, 520, 200));
    });
    await flushPreview();
    expect(api.current!.preview.has("optimistic-a1")).toBe(true);

    act(() => {
      setAnnotations([makeStroke("server-a1", 0.2), makeStroke("a2", 0.8)]);
    });
    await flushPreview();

    // The ink must not flash back: the preview follows the id swap.
    const preview: EraserPreview = api.current!.preview;
    expect(preview.has("optimistic-a1")).toBe(false);
    const fragments = preview.get("server-a1");
    expect(Array.isArray(fragments)).toBe(true);
    expect((fragments ?? []).length).toBe(2);

    act(() => {
      api.current!.handleEraserPointerUp(pointerEvent(1, 520, 200));
    });

    expect(onCommit).toHaveBeenCalledTimes(1);
    const erasures = onCommit.mock.calls[0]![0];
    expect(erasures).toHaveLength(1);
    expect(erasures[0]!.annotation.id).toBe("server-a1");
    expect(erasures[0]!.fragments).toHaveLength(2);
  });

  it("commits under the server id even when the swap lands after the last recompute", async () => {
    const { api, onCommit, setAnnotations } = setupHarness("entire", 30, [
      makeStroke("optimistic-a1", 0.2),
      makeStroke("a2", 0.8),
    ]);

    act(() => {
      api.current!.handleEraserPointerDown(pointerEvent(1, 500, 200));
    });
    await flushPreview();
    expect(api.current!.preview.get("optimistic-a1")).toBeNull();

    // Swap lands, then pointer-up fires before any new sample or animation
    // frame — the pointer-up reconcile pass must still translate the sweep.
    act(() => {
      setAnnotations([makeStroke("server-a1", 0.2), makeStroke("a2", 0.8)]);
    });
    act(() => {
      api.current!.handleEraserPointerUp(pointerEvent(1, 500, 200));
    });

    expect(onCommit).toHaveBeenCalledTimes(1);
    const erasures = onCommit.mock.calls[0]![0];
    expect(erasures).toHaveLength(1);
    expect(erasures[0]!.annotation.id).toBe("server-a1");
    expect(erasures[0]!.fragments).toEqual([]);
  });

  it("drops the preview entry when the stroke's record vanishes mid-drag (failed save rollback)", async () => {
    const { api, onCommit, setAnnotations } = setupHarness("partial", 30, [
      makeStroke("optimistic-a1", 0.2),
      makeStroke("a2", 0.8),
    ]);

    act(() => {
      api.current!.handleEraserPointerDown(pointerEvent(1, 500, 200));
    });
    await flushPreview();
    expect(api.current!.preview.has("optimistic-a1")).toBe(true);

    // The optimistic record was rolled back (create failed) — nothing left
    // to erase.
    act(() => {
      setAnnotations([makeStroke("a2", 0.8)]);
    });
    await flushPreview();
    expect(api.current!.preview.size).toBe(0);

    act(() => {
      api.current!.handleEraserPointerUp(pointerEvent(1, 500, 200));
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("tracks the cursor position while hovering without a drag", () => {
    const { api, onCommit } = setupHarness("partial");

    act(() => {
      api.current!.handleEraserPointerMove(pointerEvent(1, 250, 750));
    });
    expect(api.current!.cursorPct).toEqual({ xPct: 0.25, yPct: 0.75 });

    act(() => {
      api.current!.handleEraserPointerLeave();
    });
    expect(api.current!.cursorPct).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();
  });
});
