// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, type RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import { PortalToPageWrapper } from "./pin-layer/page-wrapper-portal";
import { PdfAnnotationSuppressedCanvas } from "./pdf-imported-annotation-canvas";
import { PdfRasterCanvasHost } from "./pdf-raster-canvas";
import { PdfRenderer, type PdfRendererRegistrationEvent } from "./pdf-renderer";
import { useFloorRailThumbnails } from "./use-floor-rail-thumbnails";
import { renderPdfThumbnail, type PdfDocumentLike } from "./floor-rail-pdf";
import { usePdfSharpPageBitmap } from "./use-pdf-sharp-page-bitmap";
import {
  usePdfHighFidelityTiles,
  type PdfTileRenderablePage,
} from "./use-pdf-high-fidelity-tiles";

const mocks = vi.hoisted(() => ({
  documentMounts: 0,
  documentUnmounts: 0,
  enqueuePdfRender: vi.fn((label: string, task: () => Promise<void> | void) => {
    void label;
    void Promise.resolve().then(() => task());
    return { cancel: vi.fn() };
  }),
  getCachedPdfBytes: vi.fn(async () => null),
  storePdfBytes: vi.fn(async () => undefined),
}));

vi.mock("@/lib/device-cache/pdf-byte-cache", () => ({
  loadCachedPdfBytesWithin: mocks.getCachedPdfBytes,
  storePdfBytes: mocks.storePdfBytes,
}));

vi.mock("./pdf-render-queue", () => ({
  enqueuePdfRender: mocks.enqueuePdfRender,
}));

vi.mock("./viewer-perf-telemetry", () => ({
  recordViewerPerfEvent: vi.fn(),
}));

vi.mock("react-pdf", async () => {
  const React = await import("react");
  return {
    pdfjs: { GlobalWorkerOptions: { workerSrc: "" } },
    Document: ({
      children,
      file,
      onLoadSuccess,
      onLoadError,
    }: {
      children: React.ReactNode;
      file: unknown;
      onLoadSuccess?: (pdf: { numPages: number; getPage: () => Promise<unknown>; getData: () => Promise<Uint8Array> }) => void;
      onLoadError?: (error: Error) => void;
    }) => {
      React.useEffect(() => {
        mocks.documentMounts += 1;
        return () => {
          mocks.documentUnmounts += 1;
        };
      }, []);
      return (
        <div
          data-testid="mock-pdf-document"
          data-file={typeof file === "string" ? file : "bytes"}
        >
          <button
            type="button"
            data-testid="trigger-load-success"
            onClick={() =>
              onLoadSuccess?.({
                numPages: 1,
                getData: async () => new Uint8Array([1, 2, 3]),
                getPage: async () => ({
                  getViewport: ({ scale }: { scale: number }) => ({
                    width: 2592 * scale,
                    height: 1728 * scale,
                  }),
                }),
              })
            }
          >
            Load
          </button>
          <button
            type="button"
            data-testid="trigger-load-error"
            onClick={() => onLoadError?.(new Error("expired token"))}
          >
            Fail
          </button>
          {children}
        </div>
      );
    },
    Page: ({
      pageNumber,
      children,
    }: {
      pageNumber: number;
      children?: React.ReactNode | ((ctx: { page: unknown }) => React.ReactNode);
    }) => {
      const mockPage = React.useMemo(
        () => ({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 2592 * scale,
            height: 1728 * scale,
          }),
          render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
        }),
        [],
      );
      return (
        <div data-testid={`mock-pdf-page-${pageNumber}`}>
          {typeof children === "function" ? children({ page: mockPage }) : children}
        </div>
      );
    },
  };
});

class NoopIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("Walkthru idle memory leak regressions (#432)", () => {
  beforeEach(() => {
    mocks.documentMounts = 0;
    mocks.documentUnmounts = 0;
    mocks.enqueuePdfRender.mockClear();
    mocks.getCachedPdfBytes.mockResolvedValue(null);
    vi.stubGlobal("IntersectionObserver", NoopIntersectionObserver);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("PortalToPageWrapper anchors via MutationObserver without scheduling requestAnimationFrame", async () => {
    const rafSpy = vi.spyOn(window, "requestAnimationFrame");
    const wrapper = document.createElement("div");
    wrapper.setAttribute("data-page-key", "floor-1:0");
    document.body.appendChild(wrapper);

    try {
      render(
        <PortalToPageWrapper floorId="floor-1" pageIndex={0}>
          <span data-testid="pin-child">Node 1</span>
        </PortalToPageWrapper>,
      );

      expect(wrapper.querySelector('[data-testid="pin-child"]')).not.toBeNull();
      expect(rafSpy).not.toHaveBeenCalled();

      // Replacing the page wrapper mid-session re-anchors via MutationObserver.
      const replacement = document.createElement("div");
      replacement.setAttribute("data-page-key", "floor-1:0");
      await act(async () => {
        wrapper.remove();
        document.body.appendChild(replacement);
        await Promise.resolve();
      });

      expect(
        replacement.querySelector('[data-testid="pin-child"]'),
      ).not.toBeNull();
      expect(rafSpy).not.toHaveBeenCalled();
      replacement.remove();
    } finally {
      wrapper.remove();
    }
  });

  it("PdfAnnotationSuppressedCanvas ignores unstable callback re-renders and releases backing store on unmount", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    const cancel = vi.fn();
    const renderPage = vi.fn(() => ({
      promise: Promise.resolve(),
      cancel,
    }));
    const page = {
      getViewport: ({ scale }: { scale: number }) => ({
        width: 2592 * scale,
        height: 1728 * scale,
      }),
      render: renderPage,
    };

    const { container, rerender, unmount } = render(
      <PdfAnnotationSuppressedCanvas
        page={page}
        scale={0.5}
        devicePixelRatio={1}
        onRenderSuccess={() => {}}
        onRenderError={() => {}}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(renderPage).toHaveBeenCalledTimes(1);
    const canvas = container.querySelector("canvas")!;
    expect(canvas.width).toBe(1296);
    expect(canvas.height).toBe(864);

    // Passing fresh inline callbacks (e.g. parent re-render) must NOT re-render the canvas.
    rerender(
      <PdfAnnotationSuppressedCanvas
        page={page}
        scale={0.5}
        devicePixelRatio={1}
        onRenderSuccess={() => {}}
        onRenderError={() => {}}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(renderPage).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();

    unmount();
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it("PdfRasterCanvasHost releases cloned canvas backing store on unmount", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const source = document.createElement("canvas");
    source.width = 400;
    source.height = 300;

    const { container, unmount } = render(
      <PdfRasterCanvasHost
        canvas={source}
        copy
        style={{ width: 400, height: 300 }}
      />,
    );
    const cloned = container.querySelector("canvas")!;
    expect(cloned).not.toBe(source);
    expect(cloned.width).toBe(400);
    expect(cloned.height).toBe(300);

    unmount();
    expect(cloned.width).toBe(0);
    expect(cloned.height).toBe(0);
    expect(source.width).toBe(400);
  });

  it("PdfRenderer keeps loaded session mounted across signedUrl refreshes for the same storagePath and recovers after error", async () => {
    const registrations: PdfRendererRegistrationEvent[] = [];
    const { rerender } = render(
      <PdfRenderer
        signedUrl="/storage/v1/object/sign/walkthrough-assets/plan.pdf?token=1"
        preview={{ url: "blob:preview-1", width: 2592, height: 1728 }}
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        assetId="asset-1"
        storagePath="u/w/floors/asset-1/plan.pdf"
        onReady={(_floorId, event) => registrations.push(event)}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.documentMounts).toBe(1);
    fireEvent.click(screen.getByTestId("trigger-load-success"));
    expect(screen.getByTestId("mock-pdf-page-1")).toBeTruthy();

    // Refreshing signedUrl and preview URL for the same storagePath must NOT remount Document.
    rerender(
      <PdfRenderer
        signedUrl="/storage/v1/object/sign/walkthrough-assets/plan.pdf?token=2"
        preview={{ url: "/api/walkthroughs/w/first-page-preview", width: 2592, height: 1728 }}
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        assetId="asset-1"
        storagePath="u/w/floors/asset-1/plan.pdf"
        onReady={(_floorId, event) => registrations.push(event)}
      />,
    );

    expect(mocks.documentMounts).toBe(1);
    expect(mocks.documentUnmounts).toBe(0);
    expect(registrations.at(-1)).toMatchObject({
      status: "ready",
      identity: {
        assetId: "asset-1",
        documentKey:
          "/storage/v1/object/sign/walkthrough-assets/plan.pdf?token=2",
      },
    });
  });

  it("PdfRenderer recovers cleanly when an errored storagePath session receives a refreshed signedUrl", async () => {
    const { rerender } = render(
      <PdfRenderer
        signedUrl="/storage/v1/object/sign/walkthrough-assets/plan.pdf?token=expired"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        assetId="asset-1"
        storagePath="u/w/floors/asset-1/plan.pdf"
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByTestId("trigger-load-error"));
    expect(screen.getByRole("alert")).toBeTruthy();

    rerender(
      <PdfRenderer
        signedUrl="/storage/v1/object/sign/walkthrough-assets/plan.pdf?token=fresh"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        assetId="asset-1"
        storagePath="u/w/floors/asset-1/plan.pdf"
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("mock-pdf-document").dataset.file).toBe(
      "/storage/v1/object/sign/walkthrough-assets/plan.pdf?token=fresh",
    );
  });

  it("usePdfSharpPageBitmap does not re-render on unchanged idle re-renders and releases canvas if unmounted during render", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "",
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);

    let resolveRender!: () => void;
    const renderSpy = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRender = resolve;
        }),
    );
    const page: PdfTileRenderablePage = {
      getViewport: () =>
        ({ width: 100, height: 100 }) as ReturnType<
          PdfTileRenderablePage["getViewport"]
        >,
      render: () => ({ promise: renderSpy(), cancel: vi.fn() }),
    };

    const originalSize = { width: 2592, height: 1728 };
    const naturalSize = { width: 3456, height: 2304 };
    const canvases: HTMLCanvasElement[] = [];

    function SharpHarness({ tick }: { tick: number }) {
      const pageShellRef = useRef<HTMLDivElement | null>(null);
      const pdfPageRef = useRef<PdfTileRenderablePage | null>(page);
      const { sharpPageBitmap } = usePdfSharpPageBitmap({
        shouldRender: true,
        originalSize,
        naturalSize,
        isPageNearViewport: true,
        floorId: "floor-1",
        pageIndex: 0,
        pageKey: "floor-1:0",
        baseScale: 2,
        dpr: 1,
        fullPageSharpRasterScale: 1.4,
        cheapPageRasterScale: 0.37,
        pageShellRef,
        pdfPageRef: pdfPageRef as RefObject<PdfTileRenderablePage | null>,
      });
      if (sharpPageBitmap && !canvases.includes(sharpPageBitmap.canvas)) {
        canvases.push(sharpPageBitmap.canvas);
      }
      return <div ref={pageShellRef} data-tick={tick} />;
    }

    const { rerender, unmount } = render(<SharpHarness tick={0} />);
    await act(async () => {
      await Promise.resolve();
      resolveRender();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(canvases).toHaveLength(1);
    expect(canvases[0].width).toBeGreaterThan(0);

    // Repeated idle re-renders must NOT allocate or render another sharp bitmap.
    rerender(<SharpHarness tick={1} />);
    rerender(<SharpHarness tick={2} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(renderSpy).toHaveBeenCalledTimes(1);

    unmount();
    expect(canvases[0].width).toBe(0);
    expect(canvases[0].height).toBe(0);
  });

  it("usePdfHighFidelityTiles does not re-render tiles across unchanged idle ticks", async () => {
    vi.useFakeTimers();
    try {
      const renderPage = vi.fn(() => ({
        promise: Promise.resolve(),
        cancel: vi.fn(),
      }));
      const page: PdfTileRenderablePage = {
        getViewport: () =>
          ({ width: 100, height: 100 }) as ReturnType<
            PdfTileRenderablePage["getViewport"]
          >,
        render: renderPage,
      };
      const originalSize = { width: 2592, height: 1728 };
      const naturalSize = { width: 3456, height: 2304 };

      function TileHarness({ tick }: { tick: number }) {
        const pageShellRef = useRef<HTMLDivElement | null>(null);
        const pdfPageRef = useRef<PdfTileRenderablePage | null>(page);
        usePdfHighFidelityTiles({
          shouldRender: true,
          originalSize,
          naturalSize,
          isPageNearViewport: true,
          floorId: "floor-1",
          pageIndex: 0,
          pageKey: "floor-1:0",
          userScale: 1,
          settledRasterScale: 1.4,
          pageShellRef,
          pdfPageRef: pdfPageRef as RefObject<PdfTileRenderablePage | null>,
        });
        return (
          <div data-testid="viewer-viewport">
            <div ref={pageShellRef} data-tick={tick} />
          </div>
        );
      }

      const { rerender } = render(<TileHarness tick={0} />);
      await act(async () => {
        vi.advanceTimersByTime(500);
      });
      rerender(<TileHarness tick={1} />);
      rerender(<TileHarness tick={2} />);
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(renderPage).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("useFloorRailThumbnails destroys cached PDF.js documents on unmount and asset swap", async () => {
    const destroyFirst = vi.fn(async () => undefined);
    const destroySecond = vi.fn(async () => undefined);
    let exposedCache: Map<string, Promise<PdfDocumentLike>> | null = null;

    function RailHarness({ floors }: { floors: FloorRecord[] }) {
      const { caches } = useFloorRailThumbnails({ floors });
      exposedCache = caches.pdf;
      return null;
    }

    const makeFloor = (assetId: string, storagePath: string): FloorRecord =>
      ({
        id: "floor-1",
        name: "Floor 1",
        level_index: 0,
        active_asset_id: assetId,
        floor_assets: [
          {
            id: assetId,
            format: "pdf",
            storage_path: storagePath,
            signedUrl: `https://cdn.example.test/${assetId}.pdf`,
            original_filename: "plan.pdf",
          },
        ],
      }) as unknown as FloorRecord;

    const { rerender, unmount } = render(
      <RailHarness floors={[makeFloor("asset-1", "p/1.pdf")]} />,
    );
    exposedCache!.set(
      "asset-1\u0000p/1.pdf",
      Promise.resolve({ getPage: vi.fn(), destroy: destroyFirst }),
    );

    rerender(<RailHarness floors={[makeFloor("asset-2", "p/2.pdf")]} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(destroyFirst).toHaveBeenCalledTimes(1);
    expect(exposedCache!.size).toBe(0);

    exposedCache!.set(
      "asset-2\u0000p/2.pdf",
      Promise.resolve({ getPage: vi.fn(), destroy: destroySecond }),
    );
    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(destroySecond).toHaveBeenCalledTimes(1);
    expect(exposedCache!.size).toBe(0);
  });

  it("renderPdfThumbnail releases its temporary canvas backing store and cleans up the PDF page", async () => {
    const createdCanvases: HTMLCanvasElement[] = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((
      tag: string,
      options?: ElementCreationOptions,
    ) => {
      const el = origCreate(tag, options);
      if (tag === "canvas") createdCanvases.push(el as HTMLCanvasElement);
      return el;
    }) as typeof document.createElement);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      scale: vi.fn(),
      fillStyle: "",
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/jpeg;base64,abc",
    );

    const cleanupPage = vi.fn();
    const fakeDoc: PdfDocumentLike = {
      getPage: async () =>
        ({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 2592 * scale,
            height: 1728 * scale,
            transform: [scale, 0, 0, -scale, 0, 1728 * scale],
          }),
          render: () => ({ promise: Promise.resolve() }),
          getTextContent: async () => ({ items: [] }),
          cleanup: cleanupPage,
        }) as unknown as Awaited<ReturnType<PdfDocumentLike["getPage"]>>,
    };

    const pdfCache = new Map<string, Promise<PdfDocumentLike>>([
      ["asset-1\u0000p/plan.pdf", Promise.resolve(fakeDoc)],
    ]);

    const result = await renderPdfThumbnail(
      {
        key: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
        sheetNumber: 1,
        title: "Plan",
        assetId: "asset-1",
        assetStoragePath: "p/plan.pdf",
        assetFormat: "pdf",
        signedUrl: "https://cdn.example.test/plan.pdf?token=refreshed",
        thumbnailHint: "",
        nodeCount: 0,
      },
      pdfCache,
    );

    expect(result?.src).toBe("data:image/jpeg;base64,abc");
    expect(cleanupPage).toHaveBeenCalledTimes(1);
    expect(createdCanvases).toHaveLength(1);
    expect(createdCanvases[0].width).toBe(0);
    expect(createdCanvases[0].height).toBe(0);
  });

  it("PdfRenderer bounds the initial base canvas on a 36x24 sheet before onLoadSuccess commits naturalSize", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as CanvasRenderingContext2D,
    );
    const { container } = render(
      <PdfRenderer
        signedUrl="/storage/v1/object/sign/walkthrough-assets/36x24.pdf?token=1"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        assetId="asset-36x24"
        storagePath="u/w/floors/asset-36x24/36x24.pdf"
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByTestId("trigger-load-success"));
    await act(async () => {
      await Promise.resolve();
    });

    const baseCanvas = container.querySelector<HTMLCanvasElement>(
      "canvas[data-pdf-annotation-suppressed-canvas]",
    );
    expect(baseCanvas).not.toBeNull();
    // 36"x24" at unbounded INITIAL_BASE_SCALE=2 would be 6912x4608 (31.8 MP).
    // Bounded by the 8 MP desktop base budget, it stays <= 8_000_000 pixels.
    expect(baseCanvas!.width * baseCanvas!.height).toBeLessThanOrEqual(8_500_000);
    expect(baseCanvas!.width).toBeLessThan(4000);
  });
});
