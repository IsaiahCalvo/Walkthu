// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { useRef, type RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PdfRasterCanvasHost } from "./pdf-raster-canvas";
import type { PdfTileRenderablePage } from "./use-pdf-high-fidelity-tiles";
import { usePdfSharpPageBitmap } from "./use-pdf-sharp-page-bitmap";

const enqueuePdfRender = vi.hoisted(() =>
  vi.fn((label: string, task: () => Promise<void> | void) => {
    void Promise.resolve().then(() => task());
    return { cancel: vi.fn() };
  }),
);

vi.mock("./pdf-render-queue", () => ({
  enqueuePdfRender,
}));

vi.mock("./viewer-perf-telemetry", () => ({
  recordViewerPerfEvent: vi.fn(),
}));

function fakePage(render = vi.fn(() => ({
  promise: Promise.resolve(),
  cancel: vi.fn(),
}))): PdfTileRenderablePage {
  return {
    getViewport: () =>
      ({ width: 100, height: 100 }) as unknown as ReturnType<
        PdfTileRenderablePage["getViewport"]
      >,
    render,
  };
}

const capturedCanvases: HTMLCanvasElement[] = [];

function Harness({
  shouldRender = true,
  isPageNearViewport,
  baseScale,
  page,
}: {
  shouldRender?: boolean;
  isPageNearViewport: boolean;
  baseScale: number;
  page: PdfTileRenderablePage;
}) {
  const pageShellRef = useRef<HTMLDivElement | null>(null);
  const pdfPageRef = useRef<PdfTileRenderablePage | null>(page);
  const { sharpPageBitmap } = usePdfSharpPageBitmap({
    shouldRender,
    originalSize: { width: 612, height: 792 },
    naturalSize: { width: 816, height: 1056 },
    isPageNearViewport,
    floorId: "floor-1",
    pageIndex: 0,
    pageKey: "floor-1:0",
    baseScale,
    dpr: 1,
    fullPageSharpRasterScale: 2.4,
    cheapPageRasterScale: 2,
    pageShellRef,
    pdfPageRef: pdfPageRef as RefObject<PdfTileRenderablePage | null>,
  });
  const canvas = sharpPageBitmap?.canvas;
  if (canvas && !capturedCanvases.includes(canvas)) {
    capturedCanvases.push(canvas);
  }
  return (
    <div
      ref={pageShellRef}
      data-testid="page-shell"
      data-has-sharp={sharpPageBitmap ? "yes" : "no"}
    />
  );
}

async function flushRenderQueue() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("PdfRasterCanvasHost", () => {
  afterEach(cleanup);

  it("adopts, swaps, and detaches rendered canvases", () => {
    const first = document.createElement("canvas");
    const second = document.createElement("canvas");
    const { container, rerender, unmount } = render(
      <PdfRasterCanvasHost
        canvas={first}
        data-pdf-sharp-page-bitmap
        style={{ width: 100, height: 100 }}
      />,
    );

    expect(
      container.querySelector("[data-pdf-sharp-page-bitmap] canvas"),
    ).toBe(first);

    rerender(
      <PdfRasterCanvasHost
        canvas={second}
        data-pdf-sharp-page-bitmap
        style={{ width: 100, height: 100 }}
      />,
    );
    expect(first.isConnected).toBe(false);
    expect(
      container.querySelector("[data-pdf-sharp-page-bitmap] canvas"),
    ).toBe(second);

    unmount();
    expect(second.isConnected).toBe(false);
  });
});

describe("usePdfSharpPageBitmap raster retention", () => {
  beforeEach(() => {
    capturedCanvases.length = 0;
    enqueuePdfRender.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "",
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("releases a sharp canvas when its page leaves the render window", async () => {
    const renderPage = vi.fn(() => ({
      promise: Promise.resolve(),
      cancel: vi.fn(),
    }));
    const page = fakePage(renderPage);
    const { getByTestId, rerender } = render(
      <Harness isPageNearViewport baseScale={2.4} page={page} />,
    );
    await flushRenderQueue();

    expect(getByTestId("page-shell").dataset.hasSharp).toBe("yes");
    expect(capturedCanvases).toHaveLength(1);
    expect(renderPage).toHaveBeenCalledWith(
      expect.objectContaining({ annotationMode: 0 }),
    );
    const canvas = capturedCanvases[0];
    expect(canvas.width).toBeGreaterThan(0);

    rerender(
      <Harness
        shouldRender={false}
        isPageNearViewport
        baseScale={2.4}
        page={page}
      />,
    );
    await flushRenderQueue();

    expect(getByTestId("page-shell").dataset.hasSharp).toBe("no");
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it("does not create a sharp raster outside the render window", async () => {
    const { getByTestId } = render(
      <Harness
        isPageNearViewport={false}
        baseScale={2.4}
        page={fakePage()}
      />,
    );
    await flushRenderQueue();

    expect(enqueuePdfRender).not.toHaveBeenCalled();
    expect(getByTestId("page-shell").dataset.hasSharp).toBe("no");
  });
});
