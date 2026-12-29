// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";

const PAGE = { floorId: "floor-1", pageIndex: 0, pageKey: "floor-1:0" };

function HookHarness() {
  const {
    effectiveByPage,
    addOptimisticAnnotation,
    markAnnotationDeleted,
    loadPageAnnotations,
    loadAllAnnotations,
  } = useStrokeAnnotationState(
    {},
    { walkthroughId: "walkthrough-1", lazyLoad: true },
  );
  const annotations = effectiveByPage[PAGE.pageKey] ?? [];

  return (
    <div>
      <output data-testid="all-pages">
        {Object.keys(effectiveByPage).sort().join(",")}
      </output>
      <button type="button" onClick={() => void loadAllAnnotations()}>
        Load all
      </button>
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

  it("feeds preview opacity to the canvas only for the picked marks and restores it on cancel", () => {
    const walkthroughId = "walkthrough-1";
    const annotations = [annotationRecord(), annotationRecord({ id: "server-2" }), annotationRecord({ id: "server-3" })];
    const { result } = renderHook(() => useStrokeAnnotationState({ [PAGE.pageKey]: annotations }, { walkthroughId }), {
      wrapper: ({ children }) => (
        <ViewerActiveStateProvider value={{ isActive: true, walkthroughId }}>{children}</ViewerActiveStateProvider>
      ),
    });
    act(() => {
      result.current.selectAnnotation("server-1");
      result.current.changeSelection("server-2", "add");
    });
    const preview = (value: number | null) => act(() => dispatchWalkthroughEvent("walkthrough.stroke.opacity.preview", {
      walkthroughId, channel: "opacity", value,
    }));
    const values = () => result.current.effectiveByPage[PAGE.pageKey]?.map((mark) => mark.stroke.opacity);
    preview(0.63);
    expect(values()).toEqual([0.63, 0.63, 1]);
    expect(annotations.map((mark) => mark.stroke.opacity)).toEqual([1, 1, 1]);
    preview(null);
    expect(values()).toEqual([1, 1, 1]);
  });

  it("shows a restyle without touching the saved mark, until it is dropped or another mark is picked", () => {
    const saved = annotationRecord();
    const { result } = renderHook(
      () => useStrokeAnnotationState({ [PAGE.pageKey]: [saved, annotationRecord({ id: "server-2" })] }, { walkthroughId: "walkthrough-1" }),
      {
        wrapper: ({ children }) => (
          <ViewerActiveStateProvider value={{ isActive: true, walkthroughId: "walkthrough-1" }}>{children}</ViewerActiveStateProvider>
        ),
      },
    );
    const colours = () => result.current.effectiveByPage[PAGE.pageKey]?.map((mark) => mark.stroke.color);
    const before = colours()!;
    const show = () => act(() => result.current.previewStrokes(new Map([[saved.id, { ...saved.stroke, color: "#123456" }]])));
    act(() => result.current.selectAnnotation(saved.id));
    show();
    expect(colours()).toEqual(["#123456", before[1]]);
    expect(result.current.savedAnnotation(result.current.effectiveByPage[PAGE.pageKey]![0]!).stroke.color).toBe(before[0]);
    act(() => result.current.previewStrokes(null));
    expect(colours()).toEqual(before);
    show();
    act(() => result.current.selectAnnotation("server-2"));
    expect(colours()).toEqual(before);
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

  it("asks again when a page's marks come back as the sign-in page", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response("<!doctype html>", { status: 200 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ annotations: [annotationRecord({ id: "server-1" })] }),
            { status: 200 },
          ),
        );
      vi.stubGlobal("fetch", fetchMock);

      render(<HookHarness />);
      fireEvent.click(screen.getByRole("button", { name: "Load page twice" }));
      await act(() => vi.advanceTimersByTimeAsync(1_000));

      expect(screen.getByTestId("ids").textContent).toBe("server-1");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says so when a page's marks never come, and Try again reads them", async () => {
    vi.useFakeTimers();
    const shown: { id: string; message: string; action: { label: string; onClick: () => void } }[] = [];
    const dismissed: string[] = [];
    const onToast = (event: Event) => shown.push((event as CustomEvent).detail);
    const onDismiss = (event: Event) => dismissed.push((event as CustomEvent).detail.id);
    window.addEventListener("app-toast", onToast);
    window.addEventListener("app-toast-dismiss", onDismiss);
    try {
      const fetchMock = vi.fn(async () => new Response("{}", { status: 500 }));
      vi.stubGlobal("fetch", fetchMock);
      render(<HookHarness />);
      fireEvent.click(screen.getByRole("button", { name: "Load page" }));
      await act(() => vi.advanceTimersByTimeAsync(4_000));
      expect(shown).toHaveLength(0);
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(shown).toHaveLength(1);
      expect(shown[0]!.message).toBe(
        "Couldn’t load the annotations on a page. The problem is on our side, not yours. Try again in a minute.",
      );

      fetchMock.mockImplementation(async () =>
        new Response(JSON.stringify({ annotations: [annotationRecord({ id: "server-1" })] }), { status: 200 }));
      await act(async () => shown[0]!.action.onClick());
      expect(screen.getByTestId("ids").textContent).toBe("server-1");
      expect(dismissed).toEqual([shown[0]!.id]);
    } finally {
      window.removeEventListener("app-toast", onToast);
      window.removeEventListener("app-toast-dismiss", onDismiss);
      vi.useRealTimers();
    }
  });

  it("loads every sheet at once and skips those sheets' own fetch", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/annotations/all")
        ? new Response(
            JSON.stringify({
              annotationsByPage: {
                "floor-1:0": [annotationRecord({ id: "server-1" })],
                "floor-2:3": [annotationRecord({ id: "server-2", floor_id: "floor-2", pageIndex: 3 })],
              },
            }),
            { status: 200 },
          )
        : new Response(JSON.stringify({ annotations: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<HookHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Load all" }));
    await waitFor(() => {
      expect(screen.getByTestId("all-pages").textContent).toBe("floor-1:0,floor-2:3");
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/walkthroughs/walkthrough-1/annotations/all",
      expect.anything(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Load page" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("ids").textContent).toBe("server-1");
  });

  it("reads a page again once the server has copied its marks (Duplicate page)", async () => {
    const answers: Array<(ids: string[]) => void> = [];
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => {
      answers.push((ids) => resolve(new Response(
        JSON.stringify({ annotations: ids.map((id) => annotationRecord({ id })) }), { status: 200 },
      )));
    })));

    render(<HookHarness />);
    // The copy shows, and is read, before the server has copied anything.
    fireEvent.click(screen.getByRole("button", { name: "Load page" }));
    act(() => {
      dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId: "another-walk" });
    });
    expect(answers).toHaveLength(1);
    act(() => {
      dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId: "walkthrough-1" });
    });
    expect(answers).toHaveLength(2);
    await act(async () => answers[1]!(["copied-1"]));
    await waitFor(() => expect(screen.getByTestId("ids").textContent).toBe("copied-1"));
    // The slow first answer no longer empties the page.
    await act(async () => answers[0]!([]));
    expect(screen.getByTestId("ids").textContent).toBe("copied-1");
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

  it("shows a copied page's marks at once when the file is on this device", () => {
    const { result, rerender } = renderHook(
      ({ marks }) => useStrokeAnnotationState(marks, { walkthroughId: "walkthrough-1" }),
      { initialProps: { marks: { "floor-1:0": [annotationRecord({ id: "a" })] } as Record<string, AnnotationRecord[]> } },
    );
    rerender({
      marks: {
        "floor-1:0": [annotationRecord({ id: "a" })],
        "floor-1:1": [annotationRecord({ id: "b", pageIndex: 1 })],
      },
    });
    expect(result.current.effectiveByPage["floor-1:1"]?.map(({ id }) => id)).toEqual(["b"]);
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
