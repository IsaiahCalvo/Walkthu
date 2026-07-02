// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { useRef, type RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

function fakePage(): PdfTileRenderablePage {
  return {
    getViewport: () =>
      ({ width: 100, height: 100 }) as unknown as ReturnType<
        PdfTileRenderablePage["getViewport"]
      >,
    render: () => ({
      promise: Promise.resolve(),
      cancel: vi.fn(),
    }),
  };
}

const capturedBitmaps: { canvas: HTMLCanvasElement }[] = [];

function Harness({
  isPageNearViewport,
  baseScale,
  page,
}: {
  isPageNearViewport: boolean;
  baseScale: number;
  page: PdfTileRenderablePage;
}) {
  const pageShellRef = useRef<HTMLDivElement | null>(null);
  const pdfPageRef = useRef<PdfTileRenderablePage | null>(page);
  const { sharpPageBitmap } = usePdfSharpPageBitmap({
    shouldRender: true,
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
  if (sharpPageBitmap && !capturedBitmaps.includes(sharpPageBitmap)) {
    capturedBitmaps.push(sharpPageBitmap);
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

describe("usePdfSharpPageBitmap raster retention", () => {
  beforeEach(() => {
    capturedBitmaps.length = 0;
    enqueuePdfRender.mockClear();
    // jsdom has no 2D canvas backend; the hook only fills a white background
    // before handing the context to pdf.js, so a minimal stub suffices.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "",
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders a sharp bitmap for near-viewport pages and releases it when the page leaves the window", async () => {
    const { getByTestId, rerender } = render(
      <Harness isPageNearViewport baseScale={2.4} page={fakePage()} />,
    );
    await flushRenderQueue();

    expect(getByTestId("page-shell").dataset.hasSharp).toBe("yes");
    expect(capturedBitmaps).toHaveLength(1);
    const { canvas } = capturedBitmaps[0];
    expect(canvas.width).toBeGreaterThan(0);

    rerender(
      <Harness isPageNearViewport={false} baseScale={2.4} page={fakePage()} />,
    );
    await flushRenderQueue();

    // Bitmap dropped from state AND its backing store zeroed — a page scrolled
    // out of the near-viewport window must not pin a full-page canvas.
    expect(getByTestId("page-shell").dataset.hasSharp).toBe("no");
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it("does not rasterize sharp bitmaps for pages outside the near-viewport window, even at bumped base scales", async () => {
    const { getByTestId } = render(
      <Harness isPageNearViewport={false} baseScale={2.4} page={fakePage()} />,
    );
    await flushRenderQueue();

    expect(enqueuePdfRender).not.toHaveBeenCalled();
    expect(getByTestId("page-shell").dataset.hasSharp).toBe("no");
  });
});
