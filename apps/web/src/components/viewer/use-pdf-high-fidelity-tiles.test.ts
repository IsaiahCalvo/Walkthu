// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  dispatchWalkthroughSignal,
} from "@/lib/walkthrough-events";
import type { PdfViewportWithRect } from "./pdf-imported-annotations";
import { RASTERIZE_SETTLE_MS } from "./viewer-transform";
import {
  HIGH_FIDELITY_INTERACTION_IDLE_MS,
  replacePdfHighFidelityTiles,
  usePdfHighFidelityTiles,
  type PdfHighFidelityTile,
  type PdfTileRenderablePage,
} from "./use-pdf-high-fidelity-tiles";

const enqueuePdfRender = vi.hoisted(() => vi.fn());

vi.mock("./pdf-render-queue", () => ({ enqueuePdfRender }));
vi.mock("./viewer-perf-telemetry", () => ({
  recordViewerPerfEvent: vi.fn(),
}));

function fakeCanvas(label: string): HTMLCanvasElement {
  return { label, width: 300, height: 300 } as unknown as HTMLCanvasElement;
}

function tile(key: string, canvas: HTMLCanvasElement): PdfHighFidelityTile {
  return {
    key,
    left: 0,
    top: 0,
    width: 100,
    height: 100,
    displayedScale: 2,
    rasterScale: 3,
    bitmapWidth: 300,
    bitmapHeight: 300,
    canvas,
  };
}

describe("replacePdfHighFidelityTiles", () => {
  it("releases only canvases that are not retained by the next tiles", () => {
    const releaseCanvas = vi.fn();
    const removed = fakeCanvas("removed");
    const retainedCanvas = fakeCanvas("retained");
    const retained = tile("b", retainedCanvas);
    const nextTiles = [retained, tile("c", fakeCanvas("new"))];

    const result = replacePdfHighFidelityTiles({
      previousTiles: [tile("a", removed), retained],
      updater: nextTiles,
      releaseCanvas,
    });

    expect(result).toBe(nextTiles);
    expect(releaseCanvas).toHaveBeenCalledTimes(1);
    expect(releaseCanvas).toHaveBeenCalledWith(removed);
  });

  it("supports updater functions and releases replaced tile canvases", () => {
    const releaseCanvas = vi.fn();
    const oldCanvas = fakeCanvas("old");
    const newCanvas = fakeCanvas("new");
    const previousTiles = [tile("a", oldCanvas)];

    const result = replacePdfHighFidelityTiles({
      previousTiles,
      updater: (prev) => [
        ...prev.filter((previous) => previous.key !== "a"),
        tile("a", newCanvas),
      ],
      releaseCanvas,
    });

    expect(result).toEqual([tile("a", newCanvas)]);
    expect(releaseCanvas).toHaveBeenCalledTimes(1);
    expect(releaseCanvas).toHaveBeenCalledWith(oldCanvas);
  });
});

function domRect({
  left,
  top,
  width,
  height,
}: {
  left: number;
  top: number;
  width: number;
  height: number;
}): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect;
}

describe("usePdfHighFidelityTiles settle timing", () => {
  const queuedCancel = vi.fn();
  let queuedRun: (() => Promise<void>) | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    queuedCancel.mockReset();
    queuedRun = null;
    enqueuePdfRender.mockReset();
    enqueuePdfRender.mockImplementation(
      (_label: string, run: () => Promise<void>) => {
        queuedRun = run;
        return { cancel: queuedCancel };
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "",
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps the 150ms detail render alive through the 180ms target update", async () => {
    let resolveRender!: () => void;
    const renderPromise = new Promise<void>((resolve) => {
      resolveRender = resolve;
    });
    const renderCancel = vi.fn();
    const page: PdfTileRenderablePage = {
      getViewport: () => ({}) as PdfViewportWithRect,
      render: vi.fn(() => ({
        promise: renderPromise,
        cancel: renderCancel,
      })),
    };
    const viewport = document.createElement("div");
    viewport.dataset.testid = "viewer-viewport";
    const pageShell = document.createElement("div");
    viewport.appendChild(pageShell);
    document.body.appendChild(viewport);
    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(
      domRect({ left: 0, top: 0, width: 500, height: 500 }),
    );
    vi.spyOn(pageShell, "getBoundingClientRect").mockReturnValue(
      domRect({ left: 0, top: 0, width: 1000, height: 1000 }),
    );

    const originalSize = { width: 75, height: 75 };
    const naturalSize = { width: 100, height: 100 };
    const pageShellRef = { current: pageShell };
    const pdfPageRef = { current: page };
    const { result, rerender, unmount } = renderHook(
      ({ targetRasterScale }: { targetRasterScale: number }) => {
        const tiles = usePdfHighFidelityTiles({
          shouldRender: true,
          originalSize,
          naturalSize,
          isPageNearViewport: true,
          floorId: "floor-1",
          pageIndex: 0,
          pageKey: "floor-1:0",
          userScale: 2,
          settledRasterScale: 2,
          pageShellRef,
          pdfPageRef,
        });
        return { targetRasterScale, ...tiles };
      },
      { initialProps: { targetRasterScale: 2 } },
    );

    act(() => {
      dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
      vi.advanceTimersByTime(HIGH_FIDELITY_INTERACTION_IDLE_MS - 1);
    });
    expect(enqueuePdfRender).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(enqueuePdfRender).toHaveBeenCalledTimes(1);
    // Model the shared queue being occupied by three full-page renders: the
    // detail request exists, but its run callback has not received a slot.
    expect(page.render).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(
        RASTERIZE_SETTLE_MS - HIGH_FIDELITY_INTERACTION_IDLE_MS,
      );
      rerender({ targetRasterScale: 4 });
    });
    expect(result.current.targetRasterScale).toBe(4);
    expect(queuedCancel).not.toHaveBeenCalled();
    expect(renderCancel).not.toHaveBeenCalled();

    await act(async () => {
      void queuedRun?.();
      await Promise.resolve();
    });
    expect(page.render).toHaveBeenCalledTimes(1);
    expect(page.render).toHaveBeenCalledWith(
      expect.objectContaining({ annotationMode: 0 }),
    );

    act(() => {
      vi.advanceTimersByTime(RASTERIZE_SETTLE_MS);
    });
    expect(enqueuePdfRender).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRender();
      await renderPromise;
    });
    unmount();
    viewport.remove();
  });
});
