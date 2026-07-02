// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";

const PAGE = { floorId: "floor-1", pageIndex: 0, pageKey: "floor-1:0" };

function HookHarness() {
  const {
    effectiveByPage,
    addOptimisticAnnotation,
    markAnnotationDeleted,
    loadPageAnnotations,
  } = useStrokeAnnotationState(
    {},
    { walkthroughId: "walkthrough-1", lazyLoad: true },
  );
  const annotations = effectiveByPage[PAGE.pageKey] ?? [];

  return (
    <div>
      <output data-testid="ids">
        {annotations.map((annotation) => annotation.id).join(",")}
      </output>
      <button
        type="button"
        onClick={() => addOptimisticAnnotation(annotationRecord({ id: "local-1" }))}
      >
        Add local
      </button>
      <button type="button" onClick={() => markAnnotationDeleted("server-1")}>
        Delete server
      </button>
      <button type="button" onClick={() => loadPageAnnotations(PAGE)}>
        Load page
      </button>
      <button
        type="button"
        onClick={() => {
          loadPageAnnotations(PAGE);
          loadPageAnnotations(PAGE);
        }}
      >
        Load page twice
      </button>
    </div>
  );
}

describe("useStrokeAnnotationState", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("caches page annotation requests", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          annotations: [annotationRecord({ id: "server-1" })],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Load page twice" }));

    await waitFor(() => {
      expect(screen.getByTestId("ids").textContent).toBe("server-1");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps optimistic adds and deletes when a page fetch resolves", async () => {
    let resolveFetch: (response: Response) => void = () => {
      throw new Error("fetch was not started");
    };
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Add local" }));
    fireEvent.click(screen.getByRole("button", { name: "Load page" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete server" }));

    resolveFetch(
      new Response(
        JSON.stringify({
          annotations: [annotationRecord({ id: "server-1" })],
        }),
        { status: 200 },
      ),
    );

    await waitFor(() => {
      expect(screen.getByTestId("ids").textContent).toBe("local-1");
    });
  });

  it("applies and clears geometry overrides on server-fetched records", () => {
    const { result } = renderHook(() =>
      useStrokeAnnotationState({
        [PAGE.pageKey]: [annotationRecord({ id: "server-1" })],
      }),
    );

    const override = {
      points: [{ xPct: 0.8, yPct: 0.9 }],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    };
    act(() => {
      result.current.setAnnotationGeometry("server-1", override);
    });
    expect(result.current.effectiveByPage[PAGE.pageKey]![0]!.stroke).toEqual(
      override,
    );
    expect(result.current.geometryOverrides.get("server-1")).toEqual(override);

    act(() => {
      result.current.clearAnnotationGeometry("server-1");
    });
    expect(
      result.current.effectiveByPage[PAGE.pageKey]![0]!.stroke.points,
    ).toEqual([{ xPct: 0.1, yPct: 0.2 }]);
  });

  it("replaceSelection sets the multi-select set and broadcasts it", () => {
    const { result } = renderHook(() => useStrokeAnnotationState({}));
    const received: string[][] = [];
    const onSelection = (e: Event) => {
      received.push(
        (e as CustomEvent<{ annotationIds?: string[] }>).detail
          ?.annotationIds ?? [],
      );
    };
    window.addEventListener(
      "walkthrough.annotations.selection.changed",
      onSelection,
    );

    act(() => {
      result.current.replaceSelection(["a1", "a2"]);
    });
    expect(Array.from(result.current.selectedAnnotationIds).sort()).toEqual([
      "a1",
      "a2",
    ]);
    expect(received.at(-1)).toEqual(["a1", "a2"]);

    window.removeEventListener(
      "walkthrough.annotations.selection.changed",
      onSelection,
    );
  });
});

function annotationRecord(
  overrides: Partial<AnnotationRecord> = {},
): AnnotationRecord {
  return {
    id: "server-1",
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [{ xPct: 0.1, yPct: 0.2 }],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
    },
    updated_at: "2026-05-29T12:00:00.000Z",
    ...overrides,
  };
}
