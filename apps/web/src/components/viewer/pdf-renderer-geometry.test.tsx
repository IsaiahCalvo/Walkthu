// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  useRef,
  useLayoutEffect,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  dispatchWalkthroughSignal,
} from "@/lib/walkthrough-events";
import type { FloorRecord } from "@/lib/walkthroughs";
import type {
  PdfRendererHandle,
  PdfRendererRegistrationEvent,
} from "./pdf-renderer";
import { PdfRenderer } from "./pdf-renderer";
import { PRELOAD_ROOT_MARGIN_PX } from "./pdf-base-scale-page";
import { useViewerPageNavigation } from "./use-viewer-page-navigation";
import type { ViewerTransform } from "./viewer-transform";
import type { ZoomMode } from "./zoom-controls";

type MockPdfDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getViewport: (input: { scale: number }) => {
      width: number;
      height: number;
    };
  }>;
};

const pdfMocks = vi.hoisted(() => ({
  document: {
    numPages: 36,
    getPage: vi.fn(async (pageNumber: number) => {
      void pageNumber;
      return {
        getViewport: ({ scale }: { scale: number }) => ({
          width: 1_224 * scale,
          height: 792 * scale,
        }),
      };
    }),
  },
  documentsByFile: {} as Record<string, MockPdfDocument>,
  pageOriginalSizes: {} as Record<number, { width: number; height: number }>,
  pageOriginalSizesByFile: {} as Record<
    string,
    Record<number, { width: number; height: number }>
  >,
  loadAnnotationAppearances: vi.fn(),
  failure: "broken PDF",
}));

vi.mock("react-pdf", async () => {
  const React = await import("react");
  const MockPdfFileContext = React.createContext("");

  return {
    pdfjs: { GlobalWorkerOptions: { workerSrc: "" } },
    Document: ({
      children,
      file,
      onLoadSuccess,
      onLoadError,
      className,
      style,
      options,
    }: {
      children: React.ReactNode;
      file: string;
      onLoadSuccess: (pdf: MockPdfDocument) => void;
      onLoadError: (error: Error) => void;
      className?: string;
      style?: React.CSSProperties;
      options?: {
        disableStream?: boolean;
        disableAutoFetch?: boolean;
        rangeChunkSize?: number;
      };
    }) => (
      <MockPdfFileContext.Provider value={file}>
        <div
          data-testid="mock-pdf-document"
          data-file={file}
          data-disable-stream={String(options?.disableStream)}
          data-disable-auto-fetch={String(options?.disableAutoFetch)}
          data-range-chunk-size={String(options?.rangeChunkSize)}
          className={className}
          style={style}
        >
          <button
            type="button"
            data-testid="load-pdf-document"
            onClick={() =>
              onLoadSuccess(pdfMocks.documentsByFile[file] ?? pdfMocks.document)
            }
          >
            Load document
          </button>
          <button
            type="button"
            data-testid="fail-pdf-document"
            onClick={() => onLoadError(new Error(pdfMocks.failure))}
          >
            Fail document
          </button>
          {children}
        </div>
      </MockPdfFileContext.Provider>
    ),
    Page: ({
      pageNumber,
      error,
      onLoadSuccess,
      onRenderSuccess,
      renderMode,
      renderAnnotationLayer,
    }: {
      pageNumber: number;
      error: React.ReactNode;
      onLoadSuccess: (page: {
        originalWidth: number;
        originalHeight: number;
        getAnnotations: () => Promise<[]>;
      }) => void;
      onRenderSuccess: () => void;
      renderMode?: string;
      renderAnnotationLayer?: boolean;
    }) => {
      const file = React.useContext(MockPdfFileContext);
      const [failed, setFailed] = React.useState(false);
      if (failed) return error;
      return (
        <div
          data-testid={`pdf-raster-${pageNumber}`}
          data-file={file}
          data-render-mode={renderMode}
          data-render-annotation-layer={String(renderAnnotationLayer)}
        >
          <button type="button" data-testid={`fail-pdf-page-${pageNumber}`} onClick={() => setFailed(true)} />
          <button
            type="button"
            data-testid={`load-pdf-page-${pageNumber}`}
            onClick={() => {
              const size = pdfMocks.pageOriginalSizesByFile[file]?.[
                pageNumber
              ] ??
                pdfMocks.pageOriginalSizes[pageNumber] ?? {
                  width: 1224,
                  height: 792,
                };
              onLoadSuccess({
                originalWidth: size.width,
                originalHeight: size.height,
                getAnnotations: async () => [],
              });
            }}
          >
            Load page {pageNumber}
          </button>
          <button
            type="button"
            data-testid={`render-pdf-page-${pageNumber}`}
            onClick={onRenderSuccess}
          >
            Render page {pageNumber}
          </button>
        </div>
      );
    },
  };
});

vi.mock("./use-pdf-imported-annotations", () => ({
  usePdfImportedAnnotations: () => ({
    annotations: [],
    annotationAppearances: new Map(),
    unsupportedAppearanceIds: new Set<string>(),
    selectedAnnotationIds: new Set<string>(),
    setAnnotations: vi.fn(),
    setSelectedAnnotationIds: vi.fn(),
    loadAnnotations: vi.fn(),
    loadAnnotationAppearances: pdfMocks.loadAnnotationAppearances,
  }),
}));

vi.mock("./use-pdf-high-fidelity-tiles", () => ({
  HIGH_FIDELITY_INTERACTION_IDLE_MS: 150,
  VIEWER_INTERACTION_EVENT: "walkthrough.viewer.interaction",
  usePdfHighFidelityTiles: () => ({ highFidelityTiles: [] }),
}));

vi.mock("./use-pdf-sharp-page-bitmap", () => ({
  usePdfSharpPageBitmap: ({ baseScale }: { baseScale: number }) => ({
    sharpPageBitmap: null,
    settledRasterScale: baseScale,
  }),
}));

vi.mock("./pdf-base-scale-overlays", () => ({
  PdfBaseScaleOverlays: () => null,
}));

class TestIntersectionObserver {
  observe() {}
  disconnect() {}
}

type ControlledPdfIntersectionObserver = {
  callback: IntersectionObserverCallback;
  options?: IntersectionObserverInit;
  observed: Element[];
  disconnected: boolean;
};

function installControlledIntersectionObservers() {
  const observers: ControlledPdfIntersectionObserver[] = [];
  class ControlledIntersectionObserver {
    readonly observed: Element[] = [];
    disconnected = false;
    constructor(
      readonly callback: IntersectionObserverCallback,
      readonly options?: IntersectionObserverInit,
    ) {
      observers.push(this);
    }
    observe(target: Element) {
      this.observed.push(target);
    }
    disconnect() {
      this.disconnected = true;
    }
  }
  vi.stubGlobal("IntersectionObserver", ControlledIntersectionObserver);
  return observers;
}

function rendererPageWindowObserver(
  observers: ControlledPdfIntersectionObserver[],
) {
  const observer = observers.find(
    (candidate) =>
      candidate.observed.length === 36 &&
      candidate.options?.rootMargin === `${PRELOAD_ROOT_MARGIN_PX}px 0px`,
  );
  if (!observer) throw new Error("Missing renderer page-window observer");
  return observer;
}

function pageShell(pageIndex: number) {
  const node = document.querySelector(`#pdf-page-${pageIndex}`);
  if (!(node instanceof HTMLDivElement)) {
    throw new Error(`Missing page shell ${pageIndex}`);
  }
  return node;
}

function heightThroughPage(pageIndex: number) {
  return Array.from({ length: pageIndex + 1 }, (_, index) =>
    Number.parseFloat(pageShell(index).style.height),
  ).reduce((sum, height) => sum + height, 0);
}

function mountedRasterPageNumbers() {
  return screen
    .queryAllByTestId(/^pdf-raster-/)
    .map((node) =>
      Number.parseInt(node.getAttribute("data-testid")!.split("-").at(-1)!, 10),
    )
    .sort((left, right) => left - right);
}

function intersectionEntry(
  target: Element,
  isIntersecting: boolean,
): IntersectionObserverEntry {
  const bounds = target.getBoundingClientRect();
  return {
    target,
    isIntersecting,
    boundingClientRect: bounds,
    intersectionRatio: isIntersecting ? 1 : 0,
    intersectionRect: bounds,
    rootBounds: null,
    time: 0,
  };
}

type GeometryNavigationHarnessApi = {
  jumpToSheet: (pageNumber: number) => Promise<boolean | undefined> | undefined;
  getTransform: () => ViewerTransform;
  getSheetCount: () => number;
};

function GeometryNavigationHarness({
  floors,
  apiRef,
}: {
  floors: FloorRecord[];
  apiRef: MutableRefObject<GeometryNavigationHarnessApi | null>;
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const zoomLayerRef = useRef<HTMLDivElement | null>(null);
  const transformRef = useRef<ViewerTransform>({ tx: 0, ty: 24, scale: 1 });
  const layerNaturalRef = useRef({ w: 1_632, h: 20_000 });
  const userMovedRef = useRef(false);
  const [transform, setTransform] = useState<ViewerTransform>({
    tx: 0,
    ty: 24,
    scale: 1,
  });
  const [, setZoomMode] = useState<ZoomMode>("custom");
  const navigation = useViewerPageNavigation({
    isActive: true,
    initialActivePageKey: `${floors[0]?.id ?? ""}:0`,
    isEmpty: false,
    floors,
    nodes: [],
    viewportRef,
    zoomLayerRef,
    transformScale: transform.scale,
    transformRef,
    layerNaturalRef,
    userMovedRef,
    setTransform,
    applyLiveTransform: (next) => {
      transformRef.current = next;
      setTransform(next);
    },
    setZoomMode: setZoomMode as Dispatch<SetStateAction<ZoomMode>>,
    notifyViewerInteraction: () => {},
  });
  useLayoutEffect(() => {
    const api: GeometryNavigationHarnessApi = {
      jumpToSheet: navigation.handlePageNumberChange,
      getTransform: () => transformRef.current,
      getSheetCount: () => navigation.sheetEntries.length,
    };
    apiRef.current = api;
    return () => {
      if (apiRef.current === api) apiRef.current = null;
    };
  }, [
    apiRef,
    navigation.handlePageNumberChange,
    navigation.sheetEntries.length,
  ]);

  return (
    <div ref={viewportRef} data-testid="integrated-viewport">
      <div
        ref={zoomLayerRef}
        data-testid="integrated-layer"
        style={{
          transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
          transformOrigin: "0 0",
        }}
      >
        {floors.map((floor) => {
          const asset =
            floor.floor_assets.find(
              (candidate) => candidate.id === floor.active_asset_id,
            ) ?? floor.floor_assets[0];
          if (!asset?.signedUrl) return null;
          return (
            <PdfRenderer
              key={floor.id}
              signedUrl={asset.signedUrl}
              assetId={asset.id}
              activeTool="select"
              scale={1}
              onPagesLoaded={(pageCount) =>
                navigation.handlePagesLoaded(floor.id, pageCount)
              }
              floorId={floor.id}
              viewportRef={viewportRef}
              onReady={navigation.handleRendererReady}
            />
          );
        })}
      </div>
    </div>
  );
}

function installVirtualPdfLayout({
  layer,
  viewport,
}: {
  layer: HTMLElement;
  viewport: HTMLElement;
}) {
  const pages = Array.from(
    layer.querySelectorAll<HTMLElement>("[data-page-key]"),
  );
  const pageTop = (page: HTMLElement) => {
    const pageIndex = pages.indexOf(page);
    return pages.slice(0, pageIndex).reduce((top, precedingPage) => {
      return top + Number.parseFloat(precedingPage.style.height) + 24;
    }, 0);
  };
  const layerHeight = () =>
    pages.reduce((height, page, index) => {
      return (
        height +
        Number.parseFloat(page.style.height) +
        (index === pages.length - 1 ? 0 : 24)
      );
    }, 0);

  Object.defineProperties(viewport, {
    clientWidth: { configurable: true, value: 1_000 },
    clientHeight: { configurable: true, value: 628 },
  });
  Object.defineProperties(layer, {
    offsetWidth: { configurable: true, get: () => 1_632 },
    scrollWidth: {
      configurable: true,
      get: () =>
        Math.max(
          1_632,
          ...pages.map((page) => Number.parseFloat(page.style.width)),
        ),
    },
    offsetHeight: { configurable: true, get: layerHeight },
    scrollHeight: { configurable: true, get: layerHeight },
  });

  for (const page of pages) {
    Object.defineProperties(page, {
      offsetTop: { configurable: true, get: () => pageTop(page) },
      offsetLeft: { configurable: true, value: 0 },
      offsetWidth: {
        configurable: true,
        get: () => Number.parseFloat(page.style.width),
      },
      offsetParent: { configurable: true, get: () => layer },
    });
    page.getBoundingClientRect = () => {
      const match = layer.style.transform.match(
        /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/,
      );
      const tx = Number.parseFloat(match?.[1] ?? "0");
      const ty = Number.parseFloat(match?.[2] ?? "0");
      const scale = Number.parseFloat(match?.[3] ?? "1");
      const inlineOffset = Number.parseFloat(
        page.dataset.pdfPageInlineOffset ?? "0",
      );
      const width = page.offsetWidth * scale;
      const height = Number.parseFloat(page.style.height) * scale;
      const left = tx + inlineOffset * scale;
      const top = ty + page.offsetTop * scale;
      return {
        x: left,
        y: top,
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        toJSON: () => ({}),
      };
    };
  }
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", TestIntersectionObserver);
  pdfMocks.document.numPages = 36;
  pdfMocks.pageOriginalSizes = {};
  pdfMocks.documentsByFile = {};
  pdfMocks.pageOriginalSizesByFile = {};
  pdfMocks.loadAnnotationAppearances.mockReset();
  pdfMocks.document.getPage.mockReset();
  pdfMocks.document.getPage.mockImplementation(async () => ({
    getViewport: ({ scale }: { scale: number }) => ({
      width: 1224 * scale,
      height: 792 * scale,
    }),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PdfRenderer page geometry", () => {
  it("paints a persisted first-page preview before PDF.js and removes it only after native page one renders", async () => {
    render(
      <PdfRenderer
        signedUrl="https://example.test/cold-preview.pdf"
        preview={{
          url: "/api/floor-assets/pdf-1/preview",
          width: 1224,
          height: 1584,
        }}
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
      />,
    );

    expect(
      screen.getByTestId("pdf-first-page-preview").getAttribute("src"),
    ).toBe("/api/floor-assets/pdf-1/preview");
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    expect(screen.getByTestId("pdf-first-page-preview")).not.toBeNull();
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    expect(screen.getByTestId("pdf-first-page-preview")).not.toBeNull();
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() =>
      expect(screen.queryByTestId("pdf-first-page-preview")).toBeNull(),
    );
  });

  it("streams the initial response while retaining PDF range support", () => {
    render(
      <PdfRenderer
        signedUrl="/storage/v1/object/sign/walkthrough-assets/floor.pdf?token=test"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
      />,
    );

    expect(screen.getByTestId("mock-pdf-document")).toMatchObject({
      dataset: expect.objectContaining({
        disableStream: "false",
        disableAutoFetch: "false",
        rangeChunkSize: "524288",
      }),
    });
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    expect(
      screen.getByTestId("pdf-raster-1").getAttribute("data-render-mode"),
    ).toBe("none");
  });

  it("starts native PDF controls alongside the raster and defers imported appearances until paint", async () => {
    const observers = installControlledIntersectionObservers();
    render(
      <PdfRenderer
        signedUrl="https://example.test/annotations.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    expect(
      screen.getByTestId("pdf-raster-1").dataset.renderAnnotationLayer,
    ).toBe("true");

    const pageObserver = observers.find(
      (candidate) =>
        candidate.observed.includes(pageShell(0)) &&
        candidate.options?.rootMargin === `${PRELOAD_ROOT_MARGIN_PX}px 0px`,
    );
    expect(pageObserver).toBeDefined();
    expect(pdfMocks.loadAnnotationAppearances).not.toHaveBeenCalled();

    act(() => {
      pageObserver?.callback(
        [intersectionEntry(pageShell(0), true)],
        {} as IntersectionObserver,
      );
    });
    expect(pdfMocks.loadAnnotationAppearances).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    expect(
      screen.getByTestId("pdf-raster-1").dataset.renderAnnotationLayer,
    ).toBe("true");
    await waitFor(() =>
      expect(pdfMocks.loadAnnotationAppearances).toHaveBeenCalledTimes(1),
    );
  });

  it("does not hydrate retained inactive PDF documents in the background", async () => {
    const requestIdleCallback = vi.fn(() => 1);
    vi.stubGlobal("requestIdleCallback", requestIdleCallback);
    vi.stubGlobal("cancelIdleCallback", vi.fn());

    render(
      <>
        <PdfRenderer
          signedUrl="https://example.test/inactive-a.pdf"
          isActive={false}
          activeTool="select"
          scale={1}
          onPagesLoaded={vi.fn()}
          floorId="floor-a"
        />
        <PdfRenderer
          signedUrl="https://example.test/inactive-b.pdf"
          isActive={false}
          activeTool="select"
          scale={1}
          onPagesLoaded={vi.fn()}
          floorId="floor-b"
        />
      </>,
    );

    screen
      .getAllByTestId("load-pdf-document")
      .forEach((button) => fireEvent.click(button));
    screen
      .getAllByTestId("load-pdf-page-1")
      .forEach((button) => fireEvent.click(button));
    screen
      .getAllByTestId("render-pdf-page-1")
      .forEach((button) => fireEvent.click(button));

    await act(async () => Promise.resolve());
    expect(requestIdleCallback).not.toHaveBeenCalled();
    expect(pdfMocks.document.getPage).not.toHaveBeenCalled();
  });

  it("refuses full-document preparation before the PDF document is ready", async () => {
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/not-ready.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );

    await expect(
      rendererHandles.at(-1)?.prepareDocumentGeometry(),
    ).resolves.toMatchObject({
      current: false,
      complete: false,
      exact: false,
      lastPageIndex: 0,
    });
    expect(pdfMocks.document.getPage).not.toHaveBeenCalled();
  });

  it("hydrates full-document geometry without rasterizing offscreen pages", async () => {
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    pdfMocks.document.numPages = 6;
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/full-geometry.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));

    await expect(
      rendererHandles.at(-1)?.prepareDocumentGeometry(),
    ).resolves.toMatchObject({
      current: true,
      complete: true,
      exact: true,
      lastPageIndex: 5,
    });

    expect(pdfMocks.document.getPage).toHaveBeenCalledTimes(5);
    expect(screen.queryByTestId("pdf-raster-6")).toBeNull();
    expect(pageShell(5).style.width).toBe("1632px");
    expect(pageShell(5).style.height).toBe("1056px");
  });

  it("keeps a 36-page late jump stable before the target page rasterizes", async () => {
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/large.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );

    fireEvent.click(screen.getByTestId("load-pdf-document"));

    expect(pageShell(19).style.width).toBe("612px");
    expect(pageShell(19).style.height).toBe("792px");
    expect(screen.queryByTestId("pdf-raster-20")).toBeNull();

    fireEvent.click(screen.getByTestId("load-pdf-page-1"));

    await waitFor(() => {
      expect(pageShell(19).style.width).toBe("1632px");
      expect(pageShell(19).style.height).toBe("1056px");
    });
    const stableHeightThroughTarget = heightThroughPage(19);
    expect(pdfMocks.document.getPage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    expect(pdfMocks.document.getPage).not.toHaveBeenCalled();

    const rendererHandle = rendererHandles.at(-1);
    expect(rendererHandle).toBeDefined();
    rendererHandle?.preparePage(19, 2);

    await waitFor(() => {
      expect(screen.getByTestId("pdf-raster-20")).toBeTruthy();
    });
    expect(heightThroughPage(19)).toBe(stableHeightThroughTarget);

    fireEvent.click(screen.getByTestId("load-pdf-page-20"));

    expect(heightThroughPage(19)).toBe(stableHeightThroughTarget);
    expect(pageShell(19).style.width).toBe("1632px");
    expect(pageShell(19).style.height).toBe("1056px");
    await waitFor(() => {
      expect(pdfMocks.document.getPage).toHaveBeenCalledTimes(35);
    });
  });

  it("evicts visited raster windows after rapid superseding page jumps", async () => {
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    let releaseDelayedGeometry!: () => void;
    let delayedPageTwo = true;
    pdfMocks.document.getPage.mockImplementation(
      (pageNumber: number) =>
        new Promise((resolve) => {
          const finish = () =>
            resolve({
              getViewport: ({ scale }: { scale: number }) => ({
                width: 1_224 * scale,
                height: 792 * scale,
              }),
            });
          if (pageNumber === 2 && delayedPageTwo) {
            delayedPageTwo = false;
            releaseDelayedGeometry = finish;
            return;
          }
          finish();
        }),
    );
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/rapid-window.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));

    const rendererHandle = rendererHandles.at(-1);
    expect(rendererHandle).toBeDefined();
    let pageTwentyPreparation: ReturnType<PdfRendererHandle["preparePage"]>;
    let pageThirtySixPreparation: ReturnType<PdfRendererHandle["preparePage"]>;
    let pageOnePreparation: ReturnType<PdfRendererHandle["preparePage"]>;

    act(() => {
      pageTwentyPreparation = rendererHandle!.preparePage(19, 2);
    });
    await waitFor(() => {
      expect(mountedRasterPageNumbers()).toEqual([1, 18, 19, 20, 21, 22]);
      expect(pdfMocks.document.getPage).toHaveBeenCalled();
    });

    act(() => {
      pageThirtySixPreparation = rendererHandle!.preparePage(35, 2);
    });
    await waitFor(() => {
      expect(mountedRasterPageNumbers()).toEqual([1, 34, 35, 36]);
    });

    act(() => {
      pageOnePreparation = rendererHandle!.preparePage(0, 2);
    });
    await waitFor(() => {
      expect(mountedRasterPageNumbers()).toEqual([1, 2, 3]);
    });

    act(() => releaseDelayedGeometry());
    await act(async () => {
      await Promise.all([
        pageTwentyPreparation!,
        pageThirtySixPreparation!,
        pageOnePreparation!,
      ]);
    });

    expect(mountedRasterPageNumbers()).toEqual([1, 2, 3]);
    expect(screen.queryByTestId("pdf-raster-20")).toBeNull();
    expect(screen.queryByTestId("pdf-raster-36")).toBeNull();
    expect(pageShell(19).style.width).toBe("1632px");
    expect(pageShell(35).style.width).toBe("1632px");
  });

  it("bounds rasters across direct 1 to 20 to 36 to 1 jumps", async () => {
    const observers = installControlledIntersectionObservers();
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());

    const viewportRef = {
      current: null,
    } as MutableRefObject<HTMLDivElement | null>;
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <div
        ref={(node) => {
          viewportRef.current = node;
        }}
      >
        <PdfRenderer
          signedUrl="https://example.test/direct-jumps.pdf"
          activeTool="select"
          scale={1}
          onPagesLoaded={vi.fn()}
          floorId="floor-1"
          viewportRef={viewportRef}
          onReady={(_floorId, event) => {
            if (event.status === "ready") rendererHandles.push(event.handle);
          }}
        />
      </div>,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => {
      expect(
        observers.some((observer) => observer.observed.length === 36),
      ).toBe(true);
    });

    const viewportRect = {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1_000,
      bottom: 628,
      width: 1_000,
      height: 628,
      toJSON: () => ({}),
    } as DOMRect;
    const visiblePageRect = {
      ...viewportRect,
      bottom: 792,
      height: 792,
    } as DOMRect;
    const offscreenPageRect = {
      ...visiblePageRect,
      top: 5_000,
      bottom: 5_792,
      y: 5_000,
    } as DOMRect;
    viewportRef.current!.getBoundingClientRect = () => viewportRect;
    let actualPageIndex = 0;
    for (let pageIndex = 0; pageIndex < 36; pageIndex += 1) {
      pageShell(pageIndex).getBoundingClientRect = () =>
        pageIndex === actualPageIndex ? visiblePageRect : offscreenPageRect;
    }

    const pageWindowObserver = rendererPageWindowObserver(observers);
    expect(pageWindowObserver.options?.root).toBe(viewportRef.current);
    expect(pageWindowObserver.options).toMatchObject({
      rootMargin: `${PRELOAD_ROOT_MARGIN_PX}px 0px`,
      threshold: 0,
    });
    act(() => {
      pageWindowObserver.callback(
        [intersectionEntry(pageShell(0), true)],
        {} as IntersectionObserver,
      );
    });

    for (const pageNumber of [20, 36, 1]) {
      await act(async () => {
        await expect(
          rendererHandles.at(-1)!.preparePage(pageNumber - 1, 2),
        ).resolves.toMatchObject({ exact: true });
      });
      const pageIndex = pageNumber - 1;
      const targetRaster = screen.getByTestId(`pdf-raster-${pageNumber}`);
      actualPageIndex = pageIndex;
      act(() => {
        pageWindowObserver.callback(
          [intersectionEntry(pageShell(pageIndex), true)],
          {} as IntersectionObserver,
        );
      });
      expect(screen.getByTestId(`pdf-raster-${pageNumber}`)).toBe(targetRaster);
      expect(mountedRasterPageNumbers().length).toBeLessThanOrEqual(5);
    }
  });

  it("keeps the true viewport raster when a prepared target only enters the preload margin", async () => {
    const observers = installControlledIntersectionObservers();
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());

    const viewportRef = {
      current: null,
    } as MutableRefObject<HTMLDivElement | null>;
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <div
        ref={(node) => {
          viewportRef.current = node;
        }}
      >
        <PdfRenderer
          signedUrl="https://example.test/preload-margin-retention.pdf"
          activeTool="select"
          scale={1}
          onPagesLoaded={vi.fn()}
          floorId="floor-1"
          viewportRef={viewportRef}
          onReady={(_floorId, event) => {
            if (event.status === "ready") rendererHandles.push(event.handle);
          }}
        />
      </div>,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => {
      expect(
        observers.some((observer) => observer.observed.length === 36),
      ).toBe(true);
    });

    const viewportRect = {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1_000,
      bottom: 628,
      width: 1_000,
      height: 628,
      toJSON: () => ({}),
    } as DOMRect;
    viewportRef.current!.getBoundingClientRect = () => viewportRect;
    const offscreenRect = {
      ...viewportRect,
      top: 5_000,
      bottom: 5_792,
      y: 5_000,
    } as DOMRect;
    for (let pageIndex = 0; pageIndex < 36; pageIndex += 1) {
      pageShell(pageIndex).getBoundingClientRect = () => offscreenRect;
    }
    const currentRect = {
      ...viewportRect,
      bottom: 792,
      height: 792,
    } as DOMRect;
    const targetPreloadRect = {
      ...viewportRect,
      top: 1_000,
      bottom: 1_792,
      y: 1_000,
      height: 792,
    } as DOMRect;
    pageShell(0).getBoundingClientRect = () => currentRect;
    pageShell(19).getBoundingClientRect = () => targetPreloadRect;

    const pageWindowObserver = rendererPageWindowObserver(observers);
    expect(pageWindowObserver.options?.rootMargin).toBe(
      `${PRELOAD_ROOT_MARGIN_PX}px 0px`,
    );
    expect(targetPreloadRect.top).toBeGreaterThan(viewportRect.bottom);
    expect(targetPreloadRect.top).toBeLessThan(
      viewportRect.bottom + PRELOAD_ROOT_MARGIN_PX,
    );
    act(() => {
      pageWindowObserver.callback(
        [intersectionEntry(pageShell(0), true)],
        {} as IntersectionObserver,
      );
    });
    await waitFor(() => {
      expect(mountedRasterPageNumbers()).toEqual([1, 2, 3]);
    });
    const currentRaster = screen.getByTestId("pdf-raster-1");

    await act(async () => {
      await expect(
        rendererHandles.at(-1)!.preparePage(19, 2),
      ).resolves.toMatchObject({ exact: true });
    });
    const preparedTargetRaster = screen.getByTestId("pdf-raster-20");
    expect(mountedRasterPageNumbers()).toEqual([1, 2, 3, 18, 19, 20, 21, 22]);

    act(() => {
      pageWindowObserver.callback(
        [
          intersectionEntry(pageShell(19), true),
          intersectionEntry(pageShell(35), true),
        ],
        {} as IntersectionObserver,
      );
    });
    expect(screen.getByTestId("pdf-raster-1")).toBe(currentRaster);
    expect(screen.getByTestId("pdf-raster-20")).toBe(preparedTargetRaster);
    expect(screen.queryByTestId("pdf-raster-36")).toBeNull();

    pageShell(0).getBoundingClientRect = () => offscreenRect;
    pageShell(19).getBoundingClientRect = () => currentRect;
    act(() => {
      pageWindowObserver.callback(
        [intersectionEntry(pageShell(19), true)],
        {} as IntersectionObserver,
      );
    });
    expect(screen.getByTestId("pdf-raster-20")).toBe(preparedTargetRaster);
    expect(mountedRasterPageNumbers()).toEqual([18, 19, 20, 21, 22]);
    expect(mountedRasterPageNumbers().length).toBeLessThanOrEqual(5);
  });

  it("keeps the current raster visible while a slow destination preflights", async () => {
    const observers = installControlledIntersectionObservers();
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    let releaseDelayedGeometry: (() => void) | null = null;
    pdfMocks.document.getPage.mockImplementation(
      (pageNumber: number) =>
        new Promise((resolve) => {
          const finish = () =>
            resolve({
              getViewport: ({ scale }: { scale: number }) => ({
                width: 1_224 * scale,
                height: 792 * scale,
              }),
            });
          if (pageNumber === 2 && releaseDelayedGeometry === null) {
            releaseDelayedGeometry = finish;
            return;
          }
          finish();
        }),
    );
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/observer-race.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => {
      expect(
        observers.some((observer) => observer.observed.length === 36),
      ).toBe(true);
    });
    const pageWindowObserver = rendererPageWindowObserver(observers);

    act(() => {
      pageWindowObserver.callback(
        [intersectionEntry(pageShell(0), true)],
        {} as IntersectionObserver,
      );
    });
    await waitFor(() => {
      expect(mountedRasterPageNumbers()).toEqual([1, 2, 3]);
    });

    let preparation!: ReturnType<PdfRendererHandle["preparePage"]>;
    act(() => {
      preparation = rendererHandles.at(-1)!.preparePage(19, 2);
    });
    await waitFor(() => {
      expect(releaseDelayedGeometry).not.toBeNull();
      expect(mountedRasterPageNumbers()).toEqual([1, 2, 3, 18, 19, 20, 21, 22]);
    });

    act(() => releaseDelayedGeometry!());
    await act(async () => {
      await expect(preparation).resolves.toMatchObject({ exact: true });
    });
    expect(mountedRasterPageNumbers()).toEqual([1, 2, 3, 18, 19, 20, 21, 22]);

    pageShell(0).getBoundingClientRect = () =>
      ({
        left: 0,
        top: 5_000,
        right: 1_000,
        bottom: 5_792,
        width: 1_000,
        height: 792,
      }) as DOMRect;
    pageShell(19).getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 1_000,
        bottom: 628,
        width: 1_000,
        height: 628,
      }) as DOMRect;
    act(() => {
      pageWindowObserver.callback(
        [
          intersectionEntry(pageShell(19), true),
          intersectionEntry(pageShell(0), false),
        ],
        {} as IntersectionObserver,
      );
    });
    await waitFor(() => {
      expect(mountedRasterPageNumbers()).toEqual([18, 19, 20, 21, 22]);
    });
  });

  it("keeps a committed target visible during a superseding slow preflight", async () => {
    const observers = installControlledIntersectionObservers();
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());

    const file = "https://example.test/committed-target-race.pdf";
    const geometryPage: Awaited<ReturnType<MockPdfDocument["getPage"]>> = {
      getViewport: ({ scale }: { scale: number }) => ({
        width: 1_224 * scale,
        height: 792 * scale,
      }),
    };
    let delayLateGeometry = false;
    let releaseLateGeometry: (() => void) | null = null;
    const pdfDocument: MockPdfDocument = {
      numPages: 36,
      getPage: vi.fn((pageNumber: number) => {
        if (delayLateGeometry && pageNumber === 21) {
          return new Promise<typeof geometryPage>((resolve) => {
            releaseLateGeometry = () => resolve(geometryPage);
          });
        }
        return Promise.resolve(geometryPage);
      }),
    };
    pdfMocks.documentsByFile = { [file]: pdfDocument };
    const floors: FloorRecord[] = [
      {
        id: "floor-1",
        name: "Floor 1",
        level_index: 0,
        active_asset_id: "asset-1",
        floor_assets: [
          {
            id: "asset-1",
            kind: "floor_plan",
            format: "pdf",
            storage_path: "walkthrough/committed-target-race.pdf",
            original_filename: "committed-target-race.pdf",
            width: null,
            height: null,
            signedUrl: file,
          },
        ],
      },
    ];
    const apiRef = {
      current: null,
    } as MutableRefObject<GeometryNavigationHarnessApi | null>;

    render(<GeometryNavigationHarness floors={floors} apiRef={apiRef} />);
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => expect(apiRef.current?.getSheetCount()).toBe(36));
    await waitFor(() => {
      expect(
        observers.some((observer) => observer.observed.length === 36),
      ).toBe(true);
    });

    const viewport = screen.getByTestId("integrated-viewport");
    const layer = screen.getByTestId("integrated-layer");
    installVirtualPdfLayout({ layer, viewport });
    viewport.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 1_000,
        bottom: 628,
        width: 1_000,
        height: 628,
        toJSON: () => ({}),
      }) as DOMRect;
    const pageWindowObserver = rendererPageWindowObserver(observers);
    act(() => {
      pageWindowObserver.callback(
        [intersectionEntry(pageShell(0), true)],
        {} as IntersectionObserver,
      );
    });

    await act(async () => {
      await expect(apiRef.current?.jumpToSheet(20)).resolves.toBe(true);
    });
    expect(pageShell(19).getBoundingClientRect().top).toBe(24);
    expect(screen.getByTestId("pdf-raster-20")).toBeTruthy();

    delayLateGeometry = true;
    let supersedingJump: Promise<boolean | undefined> | undefined;
    act(() => {
      supersedingJump = apiRef.current?.jumpToSheet(36);
    });
    await waitFor(() => expect(releaseLateGeometry).not.toBeNull());

    expect(pageShell(19).getBoundingClientRect().top).toBe(24);
    expect(mountedRasterPageNumbers()).toEqual([
      18, 19, 20, 21, 22, 34, 35, 36,
    ]);
    expect(screen.getByTestId("pdf-raster-20")).toBeTruthy();

    act(() => releaseLateGeometry!());
    await act(async () => {
      await expect(supersedingJump).resolves.toBe(true);
    });
    expect(pageShell(35).getBoundingClientRect().top).toBe(24);
    expect(screen.getByTestId("pdf-raster-36")).toBeTruthy();
  });

  it.each([14, 7])(
    "restores the low-zoom radius-two window after settling down from %sx",
    async (highScale) => {
      const observers = installControlledIntersectionObservers();
      vi.stubGlobal(
        "requestIdleCallback",
        vi.fn(() => 1),
      );
      vi.stubGlobal("cancelIdleCallback", vi.fn());
      const rendererHandles: PdfRendererHandle[] = [];
      render(
        <PdfRenderer
          signedUrl={`https://example.test/high-to-low-${highScale}.pdf`}
          activeTool="select"
          scale={1}
          onPagesLoaded={vi.fn()}
          floorId="floor-1"
          onReady={(_floorId, event) => {
            if (event.status === "ready") rendererHandles.push(event.handle);
          }}
        />,
      );
      fireEvent.click(screen.getByTestId("load-pdf-document"));
      fireEvent.click(screen.getByTestId("load-pdf-page-1"));
      fireEvent.click(screen.getByTestId("render-pdf-page-1"));
      await waitFor(() => {
        expect(
          observers.some((observer) => observer.observed.length === 36),
        ).toBe(true);
      });
      const pageWindowObserver = rendererPageWindowObserver(observers);
      const pageTwentyEntry = intersectionEntry(pageShell(19), true);

      act(() => {
        pageWindowObserver.callback(
          [pageTwentyEntry],
          {} as IntersectionObserver,
        );
        rendererHandles.at(-1)!.commitSettle(highScale);
      });
      expect(mountedRasterPageNumbers()).toEqual(
        highScale >= 8 ? [20] : [19, 20, 21],
      );
      expect(pageShell(19).dataset.baseScale).toBe(String(highScale));

      act(() => {
        rendererHandles.at(-1)!.commitSettle(2.2);
      });
      expect(mountedRasterPageNumbers()).toEqual([18, 19, 20, 21, 22]);
      expect(pageShell(19).dataset.baseScale).toBe(String(highScale));

      act(() => {
        pageWindowObserver.callback(
          [pageTwentyEntry],
          {} as IntersectionObserver,
        );
      });
      expect(mountedRasterPageNumbers()).toEqual([18, 19, 20, 21, 22]);
      expect(pageShell(19).dataset.baseScale).toBe(String(highScale));
    },
  );

  it("keeps the raster window stable across the 150ms refresh and 180ms same-scale settle", async () => {
    const observers = installControlledIntersectionObservers();
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/high-zoom-stable-window.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => {
      expect(
        observers.some((observer) => observer.observed.length === 36),
      ).toBe(true);
    });
    const pageWindowObserver = rendererPageWindowObserver(observers);
    const pageTwentyEntry = intersectionEntry(pageShell(19), true);
    act(() => {
      pageWindowObserver.callback(
        [pageTwentyEntry],
        {} as IntersectionObserver,
      );
      rendererHandles.at(-1)!.commitSettle(7);
    });
    expect(mountedRasterPageNumbers()).toEqual([19, 20, 21]);
    const retainedRaster = screen.getByTestId("pdf-raster-20");

    vi.useFakeTimers();
    try {
      act(() => {
        dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
      });
      window.setTimeout(() => {
        rendererHandles.at(-1)!.commitSettle(7);
      }, 180);

      act(() => vi.advanceTimersByTime(150));
      expect(mountedRasterPageNumbers()).toEqual([19, 20, 21]);
      expect(screen.getByTestId("pdf-raster-20")).toBe(retainedRaster);

      act(() => vi.advanceTimersByTime(30));
      expect(mountedRasterPageNumbers()).toEqual([19, 20, 21]);
      expect(screen.getByTestId("pdf-raster-20")).toBe(retainedRaster);
    } finally {
      vi.useRealTimers();
    }
  });

  it("releases exact destinations without letting an old request clear its replacement", async () => {
    const observers = installControlledIntersectionObservers();
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/aborted-exact-navigation.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => {
      expect(
        observers.some((observer) => observer.observed.length === 36),
      ).toBe(true);
    });
    const pageWindowObserver = rendererPageWindowObserver(observers);
    act(() => {
      pageWindowObserver.callback(
        [intersectionEntry(pageShell(0), true)],
        {} as IntersectionObserver,
      );
    });
    const activeWindow = mountedRasterPageNumbers();

    vi.useFakeTimers();
    try {
      await act(async () => {
        await expect(
          rendererHandles.at(-1)!.preparePage(19, 2),
        ).resolves.toMatchObject({ exact: true });
      });
      expect(mountedRasterPageNumbers()).toEqual([
        ...activeWindow,
        18,
        19,
        20,
        21,
        22,
      ]);

      act(() => vi.advanceTimersByTime(1_000));
      await act(async () => {
        await expect(
          rendererHandles.at(-1)!.preparePage(35, 2),
        ).resolves.toMatchObject({ exact: true });
      });
      expect(mountedRasterPageNumbers()).toEqual([...activeWindow, 34, 35, 36]);

      act(() => vi.advanceTimersByTime(500));
      expect(mountedRasterPageNumbers()).toEqual([...activeWindow, 34, 35, 36]);

      act(() => vi.advanceTimersByTime(1_000));
      expect(mountedRasterPageNumbers()).toEqual(activeWindow);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not let a superseded preparation clear the latest target", async () => {
    const observers = installControlledIntersectionObservers();
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    let releasePageTwo: (() => void) | null = null;
    let releasePageThirtySix: (() => void) | null = null;
    pdfMocks.document.getPage.mockImplementation(
      (pageNumber: number) =>
        new Promise((resolve) => {
          const finish = () =>
            resolve({
              getViewport: ({ scale }: { scale: number }) => ({
                width: 1_224 * scale,
                height: 792 * scale,
              }),
            });
          if (pageNumber === 2 && releasePageTwo === null) {
            releasePageTwo = finish;
            return;
          }
          if (pageNumber === 36 && releasePageThirtySix === null) {
            releasePageThirtySix = finish;
            return;
          }
          finish();
        }),
    );
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/superseding-preparations.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => {
      expect(
        observers.some((observer) => observer.observed.length === 36),
      ).toBe(true);
    });
    const pageWindowObserver = rendererPageWindowObserver(observers);
    act(() => {
      pageWindowObserver.callback(
        [intersectionEntry(pageShell(0), true)],
        {} as IntersectionObserver,
      );
    });

    const rendererHandle = rendererHandles.at(-1)!;
    let firstPreparation!: ReturnType<PdfRendererHandle["preparePage"]>;
    let latestPreparation!: ReturnType<PdfRendererHandle["preparePage"]>;
    act(() => {
      firstPreparation = rendererHandle.preparePage(19, 2);
      latestPreparation = rendererHandle.preparePage(35, 2);
    });
    await waitFor(() => {
      expect(releasePageTwo).not.toBeNull();
      expect(mountedRasterPageNumbers()).toEqual([1, 2, 3, 34, 35, 36]);
    });

    act(() => releasePageTwo!());
    await act(async () => {
      await expect(firstPreparation).resolves.toMatchObject({ exact: true });
    });
    await waitFor(() => expect(releasePageThirtySix).not.toBeNull());
    expect(mountedRasterPageNumbers()).toEqual([1, 2, 3, 34, 35, 36]);

    act(() => releasePageThirtySix!());
    await act(async () => {
      await expect(latestPreparation).resolves.toMatchObject({ exact: true });
    });
    expect(mountedRasterPageNumbers()).toEqual([1, 2, 3, 34, 35, 36]);
  });

  it("restores the current window when destination geometry fails", async () => {
    const observers = installControlledIntersectionObservers();
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    pdfMocks.document.getPage.mockRejectedValue(new Error("geometry rejected"));
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/failed-preflight.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => {
      expect(
        observers.some((observer) => observer.observed.length === 36),
      ).toBe(true);
    });
    const pageWindowObserver = rendererPageWindowObserver(observers);
    act(() => {
      pageWindowObserver.callback(
        [intersectionEntry(pageShell(0), true)],
        {} as IntersectionObserver,
      );
    });

    let result:
      Awaited<ReturnType<PdfRendererHandle["preparePage"]>> | undefined;
    await act(async () => {
      result = await rendererHandles.at(-1)!.preparePage(19, 2);
    });
    expect(result).toMatchObject({ exact: false });
    expect(mountedRasterPageNumbers()).toEqual([1, 2, 3]);
  });

  it("ignores stale observer callbacks and clears pending pages when inactive", async () => {
    const observers = installControlledIntersectionObservers();
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    let releaseDelayedGeometry: (() => void) | null = null;
    pdfMocks.document.getPage.mockImplementation(
      (pageNumber: number) =>
        new Promise((resolve) => {
          const finish = () =>
            resolve({
              getViewport: ({ scale }: { scale: number }) => ({
                width: 1_224 * scale,
                height: 792 * scale,
              }),
            });
          if (pageNumber === 2 && releaseDelayedGeometry === null) {
            releaseDelayedGeometry = finish;
            return;
          }
          finish();
        }),
    );
    const rendererHandles: PdfRendererHandle[] = [];
    const renderer = (isActive: boolean) => (
      <PdfRenderer
        signedUrl="https://example.test/inactive-observer.pdf"
        isActive={isActive}
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />
    );
    const { rerender } = render(renderer(true));
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => {
      expect(
        observers.some((observer) => observer.observed.length === 36),
      ).toBe(true);
    });
    const staleObserver = rendererPageWindowObserver(observers);
    act(() => {
      staleObserver.callback(
        [intersectionEntry(pageShell(0), true)],
        {} as IntersectionObserver,
      );
    });
    let preparation!: ReturnType<PdfRendererHandle["preparePage"]>;
    act(() => {
      preparation = rendererHandles.at(-1)!.preparePage(19, 2);
    });
    await waitFor(() => {
      expect(releaseDelayedGeometry).not.toBeNull();
      expect(mountedRasterPageNumbers()).toEqual([1, 2, 3, 18, 19, 20, 21, 22]);
    });

    rerender(renderer(false));
    expect(staleObserver.disconnected).toBe(true);
    await waitFor(() => {
      expect(mountedRasterPageNumbers()).toEqual([1, 2, 3]);
    });
    act(() => {
      staleObserver.callback(
        [intersectionEntry(pageShell(19), true)],
        {} as IntersectionObserver,
      );
    });
    expect(mountedRasterPageNumbers()).toEqual([1, 2, 3]);

    act(() => releaseDelayedGeometry!());
    await act(async () => {
      await preparation;
    });
    rerender(renderer(true));
    await waitFor(() => {
      expect(
        // Page-window observers only, not the shared page-preview one.
        observers.filter(
          (observer) =>
            observer.observed.length === 36 &&
            observer.options?.rootMargin === `${PRELOAD_ROOT_MARGIN_PX}px 0px`,
        ),
      ).toHaveLength(2);
    });

    act(() => {
      staleObserver.callback(
        [intersectionEntry(pageShell(35), true)],
        {} as IntersectionObserver,
      );
    });
    expect(mountedRasterPageNumbers()).toEqual([1, 2, 3]);
  });

  it("hydrates mixed page sizes after first canvas without rasterizing them", async () => {
    pdfMocks.document.numPages = 3;
    pdfMocks.document.getPage.mockImplementation(
      async (pageNumber: number) => ({
        getViewport: ({ scale }: { scale: number }) =>
          pageNumber === 3
            ? { width: 600 * scale, height: 900 * scale }
            : { width: 1224 * scale, height: 792 * scale },
      }),
    );

    render(
      <PdfRenderer
        signedUrl="https://example.test/mixed.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
      />,
    );

    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));

    await waitFor(() => {
      expect(pageShell(2).style.width).toBe("1632px");
      expect(pageShell(2).style.height).toBe("1056px");
    });
    expect(screen.queryByTestId("pdf-raster-3")).toBeNull();

    fireEvent.click(screen.getByTestId("render-pdf-page-1"));

    await waitFor(() => {
      expect(pageShell(2).style.width).toBe("800px");
      expect(pageShell(2).style.height).toBe("1200px");
    });
    expect(screen.queryByTestId("pdf-raster-3")).toBeNull();
    expect(pdfMocks.document.getPage).toHaveBeenCalledTimes(2);
  });

  it("preflights mixed geometry through page 20 before its raster can shift the jump", async () => {
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    for (let pageNumber = 2; pageNumber <= 36; pageNumber += 2) {
      pdfMocks.pageOriginalSizes[pageNumber] = { width: 600, height: 900 };
    }
    pdfMocks.document.getPage.mockImplementation(async (pageNumber: number) => {
      const size = pdfMocks.pageOriginalSizes[pageNumber] ?? {
        width: 1224,
        height: 792,
      };
      return {
        getViewport: ({ scale }: { scale: number }) => ({
          width: size.width * scale,
          height: size.height * scale,
        }),
      };
    });
    const rendererHandles: PdfRendererHandle[] = [];

    render(
      <PdfRenderer
        signedUrl="https://example.test/mixed-36.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));

    const rendererHandle = rendererHandles.at(-1);
    expect(rendererHandle).toBeDefined();
    await act(async () => {
      await rendererHandle?.preparePage(19, 2);
    });

    expect(pageShell(1).style.height).toBe("1200px");
    expect(pageShell(19).style.width).toBe("800px");
    expect(pageShell(19).style.height).toBe("1200px");
    const exactHeightThroughTarget = heightThroughPage(19);

    fireEvent.click(screen.getByTestId("load-pdf-page-20"));

    expect(heightThroughPage(19)).toBe(exactHeightThroughTarget);
    expect(pageShell(19).style.width).toBe("800px");
    expect(pageShell(19).style.height).toBe("1200px");
  });

  it("keeps the centered document column fixed when a later page is widest", async () => {
    let runIdleCallback!: () => void;
    const requestIdleCallback = vi.fn((callback: IdleRequestCallback) => {
      runIdleCallback = () =>
        callback({ didTimeout: false, timeRemaining: () => 50 });
      return 1;
    });
    vi.stubGlobal("requestIdleCallback", requestIdleCallback);
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    pdfMocks.document.numPages = 10;
    pdfMocks.pageOriginalSizes = {
      1: { width: 1224, height: 792 },
      2: { width: 600, height: 900 },
      10: { width: 1800, height: 900 },
    };
    pdfMocks.document.getPage.mockImplementation(async (pageNumber: number) => {
      const size = pdfMocks.pageOriginalSizes[pageNumber] ?? {
        width: 1224,
        height: 792,
      };
      return {
        getViewport: ({ scale }: { scale: number }) => ({
          width: size.width * scale,
          height: size.height * scale,
        }),
      };
    });
    const rendererHandles: PdfRendererHandle[] = [];

    render(
      <PdfRenderer
        signedUrl="https://example.test/widest-suffix.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));

    await act(async () => {
      await rendererHandles.at(-1)?.preparePage(1, 2);
    });
    const documentColumn = screen.getByTestId("pdf-renderer");
    expect(documentColumn.style.width).toBe("1632px");
    expect(pageShell(1).style.width).toBe("800px");
    expect(pageShell(1).classList.contains("mx-auto")).toBe(false);
    expect(pageShell(1).dataset.pdfPageInlineOffset).toBe("416");
    expect(pageShell(1).style.transform).toBe("translateX(416px)");
    const targetLeft =
      (Number.parseFloat(documentColumn.style.width) -
        Number.parseFloat(pageShell(1).style.width)) /
      2;

    expect(requestIdleCallback).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("render-pdf-page-1"));
    await waitFor(() => expect(requestIdleCallback).toHaveBeenCalledTimes(1));
    act(() => runIdleCallback());
    await waitFor(() => {
      expect(pageShell(9).style.width).toBe("2400px");
    });

    expect(screen.queryByTestId("pdf-raster-10")).toBeNull();
    expect(documentColumn.style.width).toBe("1632px");
    expect(pageShell(9).dataset.pdfPageInlineOffset).toBe("-384");
    expect(pageShell(9).style.transform).toBe("translateX(-384px)");
    expect(
      (Number.parseFloat(documentColumn.style.width) -
        Number.parseFloat(pageShell(1).style.width)) /
        2,
    ).toBe(targetLeft);
  });

  it("keeps an applied later-floor jump fixed after real background geometry finishes", async () => {
    const idleCallbacks: IdleRequestCallback[] = [];
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn((callback: IdleRequestCallback) => {
        idleCallbacks.push(callback);
        return idleCallbacks.length;
      }),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());

    const precedingFile = "https://example.test/preceding-floor.pdf";
    const targetFile = "https://example.test/target-floor.pdf";
    const precedingSizes = {
      1: { width: 900, height: 700 },
      2: { width: 600, height: 900 },
      3: { width: 720, height: 1_000 },
    };
    const targetSizes = {
      1: { width: 1_224, height: 792 },
      2: { width: 600, height: 900 },
      3: { width: 700, height: 980 },
      4: { width: 1_000, height: 700 },
      5: { width: 650, height: 1_100 },
      6: { width: 1_800, height: 900 },
    };
    const geometryDocument = (
      sizes: Record<number, { width: number; height: number }>,
    ) => ({
      numPages: Object.keys(sizes).length,
      getPage: vi.fn(async (pageNumber: number) => {
        const size = sizes[pageNumber]!;
        return {
          getViewport: ({ scale }: { scale: number }) => ({
            width: size.width * scale,
            height: size.height * scale,
          }),
        };
      }),
    });
    const precedingDocument = geometryDocument(precedingSizes);
    const targetDocument = geometryDocument(targetSizes);
    pdfMocks.documentsByFile = {
      [precedingFile]: precedingDocument,
      [targetFile]: targetDocument,
    };
    pdfMocks.pageOriginalSizesByFile = {
      [precedingFile]: precedingSizes,
      [targetFile]: targetSizes,
    };
    const floors: FloorRecord[] = [
      {
        id: "preceding-floor",
        name: "Preceding",
        level_index: 0,
        active_asset_id: "preceding-asset",
        floor_assets: [
          {
            id: "preceding-asset",
            kind: "floor_plan",
            format: "pdf",
            storage_path: "walkthrough/preceding.pdf",
            original_filename: "preceding.pdf",
            width: null,
            height: null,
            signedUrl: precedingFile,
          },
        ],
      },
      {
        id: "target-floor",
        name: "Target",
        level_index: 1,
        active_asset_id: "target-asset",
        floor_assets: [
          {
            id: "target-asset",
            kind: "floor_plan",
            format: "pdf",
            storage_path: "walkthrough/target.pdf",
            original_filename: "target.pdf",
            width: null,
            height: null,
            signedUrl: targetFile,
          },
        ],
      },
    ];
    const apiRef = {
      current: null,
    } as MutableRefObject<GeometryNavigationHarnessApi | null>;

    render(<GeometryNavigationHarness floors={floors} apiRef={apiRef} />);
    const pdfRoot = (file: string) => {
      const root = screen
        .getAllByTestId("mock-pdf-document")
        .find((candidate) => candidate.dataset.file === file);
      if (!root) throw new Error(`Missing mocked PDF ${file}`);
      return within(root);
    };
    fireEvent.click(pdfRoot(precedingFile).getByTestId("load-pdf-document"));
    fireEvent.click(pdfRoot(targetFile).getByTestId("load-pdf-document"));
    fireEvent.click(pdfRoot(precedingFile).getByTestId("load-pdf-page-1"));
    fireEvent.click(pdfRoot(targetFile).getByTestId("load-pdf-page-1"));
    fireEvent.click(pdfRoot(precedingFile).getByTestId("render-pdf-page-1"));
    fireEvent.click(pdfRoot(targetFile).getByTestId("render-pdf-page-1"));

    await waitFor(() => expect(apiRef.current?.getSheetCount()).toBe(9));
    await waitFor(() => expect(idleCallbacks).toHaveLength(2));
    const viewport = screen.getByTestId("integrated-viewport");
    const layer = screen.getByTestId("integrated-layer");
    installVirtualPdfLayout({ layer, viewport });

    await act(async () => {
      await apiRef.current?.jumpToSheet(5);
    });
    const target = layer.querySelector<HTMLElement>(
      '[data-page-key="target-floor:1"]',
    );
    if (!target) throw new Error("Missing integrated target page");
    const targetTopAfterJump = target.offsetTop;
    const rectAfterJump = target.getBoundingClientRect();
    const transformAfterJump = apiRef.current?.getTransform();
    expect(rectAfterJump.top).toBe(24);
    expect(precedingDocument.getPage).toHaveBeenCalledTimes(2);
    expect(targetDocument.getPage).toHaveBeenCalledTimes(1);

    act(() => {
      for (const callback of idleCallbacks) {
        callback({ didTimeout: false, timeRemaining: () => 50 });
      }
    });
    await waitFor(() =>
      expect(targetDocument.getPage).toHaveBeenCalledTimes(5),
    );
    await waitFor(() => {
      const widestSuffix = layer.querySelector<HTMLElement>(
        '[data-page-key="target-floor:5"]',
      );
      expect(widestSuffix?.style.width).toBe("2400px");
    });

    const rectAfterBackground = target.getBoundingClientRect();
    expect(target.offsetTop).toBe(targetTopAfterJump);
    expect(rectAfterBackground.top).toBe(rectAfterJump.top);
    expect(rectAfterBackground.left).toBe(rectAfterJump.left);
    expect(apiRef.current?.getTransform()).toEqual(transformAfterJump);
    expect(precedingDocument.getPage).toHaveBeenCalledTimes(2);
  });

  it("resets retained page geometry when the PDF file changes", async () => {
    const rendererHandles: PdfRendererHandle[] = [];
    const handleReady = (
      _floorId: string,
      event: PdfRendererRegistrationEvent,
    ) => {
      if (event.status === "ready") rendererHandles.push(event.handle);
    };
    const { rerender } = render(
      <PdfRenderer
        signedUrl="https://example.test/first.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={handleReady}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    await act(async () => {
      await rendererHandles.at(-1)?.preparePage(0, 2);
    });
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));
    expect(pageShell(0).style.width).toBe("1632px");
    expect(pageShell(0).style.height).toBe("1056px");

    rerender(
      <PdfRenderer
        signedUrl="https://example.test/second.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={handleReady}
      />,
    );

    expect(document.querySelector("#pdf-page-0")).toBeNull();

    pdfMocks.document.getPage.mockImplementation(async () => ({
      getViewport: ({ scale }: { scale: number }) => ({
        width: 600 * scale,
        height: 900 * scale,
      }),
    }));
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    await act(async () => {
      await rendererHandles.at(-1)?.preparePage(0, 2);
    });

    expect(pageShell(0).style.width).toBe("800px");
    expect(pageShell(0).style.height).toBe("1200px");

    pdfMocks.pageOriginalSizes[1] = { width: 600, height: 900 };
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));

    await waitFor(() => {
      expect(pageShell(0).style.width).toBe("800px");
      expect(pageShell(0).style.height).toBe("1200px");
    });
  });

  it("explains an individual offline page failure without removing the rest of the PDF", async () => {
    const handles: PdfRendererHandle[] = [];
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      render(
        <PdfRenderer signedUrl="https://files.test/doc.pdf" activeTool="select" scale={1}
          onPagesLoaded={vi.fn()} floorId="floor-1"
          onReady={(_, event) => { if (event.status === "ready") handles.push(event.handle); }} />,
      );
      fireEvent.click(screen.getByTestId("load-pdf-document"));
      fireEvent.click(screen.getByTestId("load-pdf-page-1"));
      fireEvent.click(screen.getByTestId("render-pdf-page-1"));
      act(() => { handles.at(-1)?.preparePage(1, 1); });
      fireEvent.click(await screen.findByTestId("fail-pdf-page-2"));
      expect(screen.getByRole("alert").textContent).toContain("Reconnect and reopen the drawing");
      expect(screen.getByTestId("pdf-raster-1")).toBeTruthy();
    } finally {
      online.mockRestore();
    }
  });

  it("explains an uncached offline PDF, hides signed links, and can retry after reconnecting", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    pdfMocks.failure = "Unexpected response for https://files.test/doc.pdf?token=private";
    try {
      render(
        <PdfRenderer signedUrl="https://files.test/doc.pdf" activeTool="select" scale={1}
          onPagesLoaded={vi.fn()} floorId="floor-1" />,
      );
      fireEvent.click(screen.getByTestId("fail-pdf-document"));
      expect(screen.getByRole("alert").textContent).toContain("Reconnect and try again");
      expect(screen.getByRole("alert").textContent).not.toContain("private");
      online.mockReturnValue(true);
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      fireEvent.click(screen.getByTestId("fail-pdf-document"));
      expect(screen.getByRole("alert").textContent).not.toContain("private");
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      fireEvent.click(screen.getByTestId("load-pdf-document"));
      expect(screen.getByTestId("pdf-raster-1")).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      online.mockRestore();
      pdfMocks.failure = "broken PDF";
    }
  });

  it("starts a clean document session after a prior URL failed", () => {
    const { rerender } = render(
      <PdfRenderer
        signedUrl="https://example.test/broken.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
      />,
    );

    fireEvent.click(screen.getByTestId("fail-pdf-document"));
    expect(screen.getByText(/Couldn’t load PDF/).textContent).toBe(
      "Couldn’t load PDF. Check your connection and try again.",
    );

    rerender(
      <PdfRenderer
        signedUrl="https://example.test/recovered.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
      />,
    );

    expect(screen.queryByText(/Couldn’t load PDF/)).toBeNull();
    expect(screen.getByTestId("mock-pdf-document").dataset.file).toBe(
      "https://example.test/recovered.pdf",
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    expect(screen.getByTestId("pdf-raster-1")).toBeTruthy();
    expect(screen.queryByTestId("pdf-raster-20")).toBeNull();
  });

  it("opens the PDF through the app's file route when its R2 copy is missing", () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    try {
      render(
        <PdfRenderer
          signedUrl="https://acct.r2.cloudflarestorage.com/walkthru-files/walkthrough-assets/p/Plan.pdf?X-Amz-Signature=x"
          activeTool="select"
          scale={1}
          onPagesLoaded={vi.fn()}
          floorId="floor-1"
          assetId="asset-1"
        />,
      );

      fireEvent.click(screen.getByTestId("fail-pdf-document"));
      expect(screen.queryByText(/Couldn’t load PDF/)).toBeNull();
      expect(screen.getByTestId("mock-pdf-document").dataset.file).toMatch(
        /^\/api\/floor-assets\/asset-1\/file\?v=/,
      );
      expect(fetchSpy).toHaveBeenCalledWith("/api/floor-assets/asset-1/r2-miss", {
        method: "POST",
        keepalive: true,
      });

      // The original failing too is a real error, shown once.
      fireEvent.click(screen.getByTestId("fail-pdf-document"));
      expect(screen.getByText(/Couldn’t load PDF/).textContent).toBe(
        "Couldn’t load PDF. Check your connection and try again.",
      );
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("resets the rendered window and raster targets when the PDF URL changes", async () => {
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const rendererHandles: PdfRendererHandle[] = [];
    const handleReady = (
      _floorId: string,
      event: PdfRendererRegistrationEvent,
    ) => {
      if (event.status === "ready") rendererHandles.push(event.handle);
    };
    const { rerender } = render(
      <PdfRenderer
        signedUrl="https://example.test/first-window.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={handleReady}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));

    await act(async () => {
      const result = await rendererHandles.at(-1)?.preparePage(19, 4);
      expect(result).toMatchObject({
        current: true,
        complete: true,
        exact: true,
      });
    });
    expect(screen.getByTestId("pdf-raster-20")).toBeTruthy();
    expect(pageShell(19).dataset.baseScale).toBe("4");

    rerender(
      <PdfRenderer
        signedUrl="https://example.test/second-window.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={handleReady}
      />,
    );
    expect(document.querySelector("#pdf-page-0")).toBeNull();

    fireEvent.click(screen.getByTestId("load-pdf-document"));
    expect(screen.getByTestId("pdf-raster-1")).toBeTruthy();
    expect(screen.queryByTestId("pdf-raster-20")).toBeNull();
    expect(pageShell(19).dataset.baseScale).toBe("2");
  });

  it("reports incomplete geometry after a transient proxy failure and recovers on retry", async () => {
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    pdfMocks.document.numPages = 2;
    pdfMocks.document.getPage
      .mockRejectedValueOnce(new Error("temporary getPage failure"))
      .mockResolvedValue({
        getViewport: ({ scale }: { scale: number }) => ({
          width: 600 * scale,
          height: 900 * scale,
        }),
      });
    const rendererHandles: PdfRendererHandle[] = [];
    render(
      <PdfRenderer
        signedUrl="https://example.test/transient.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={(_floorId, event) => {
          if (event.status === "ready") rendererHandles.push(event.handle);
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    fireEvent.click(screen.getByTestId("load-pdf-page-1"));

    await act(async () => {
      await expect(
        rendererHandles.at(-1)?.preparePage(1, 2),
      ).resolves.toMatchObject({
        current: true,
        complete: true,
        exact: false,
        missingPageIndices: [1],
      });
      await expect(
        rendererHandles.at(-1)?.preparePage(1, 2),
      ).resolves.toMatchObject({
        current: true,
        complete: true,
        exact: true,
        missingPageIndices: [],
      });
    });
    expect(pdfMocks.document.getPage).toHaveBeenCalledTimes(2);
  });

  it("settles a pending preparation when the PDF file switches without waiting for getPage", async () => {
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    pdfMocks.document.numPages = 1;
    let releaseOldProxy!: () => void;
    pdfMocks.document.getPage.mockImplementationOnce(
      () =>
        new Promise<{
          getViewport: (input: { scale: number }) => {
            width: number;
            height: number;
          };
        }>((resolve) => {
          releaseOldProxy = () =>
            resolve({
              getViewport: ({ scale }) => ({
                width: 1_224 * scale,
                height: 792 * scale,
              }),
            });
        }),
    );
    const rendererHandles: PdfRendererHandle[] = [];
    const handleReady = (
      _floorId: string,
      event: PdfRendererRegistrationEvent,
    ) => {
      if (event.status === "ready") rendererHandles.push(event.handle);
    };
    const { rerender } = render(
      <PdfRenderer
        signedUrl="https://example.test/pending-old.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={handleReady}
      />,
    );
    fireEvent.click(screen.getByTestId("load-pdf-document"));
    const oldHandle = rendererHandles.at(-1);
    const oldPreparation = oldHandle?.preparePage(0, 2);
    await waitFor(() => {
      expect(pdfMocks.document.getPage).toHaveBeenCalledTimes(1);
    });

    rerender(
      <PdfRenderer
        signedUrl="https://example.test/current-new.pdf"
        activeTool="select"
        scale={1}
        onPagesLoaded={vi.fn()}
        floorId="floor-1"
        onReady={handleReady}
      />,
    );
    pdfMocks.document.getPage.mockResolvedValue({
      getViewport: ({ scale }: { scale: number }) => ({
        width: 600 * scale,
        height: 900 * scale,
      }),
    });

    const oldSettlement = await Promise.race([
      oldPreparation,
      new Promise<{ timedOut: true }>((resolve) => {
        window.setTimeout(() => resolve({ timedOut: true }), 50);
      }),
    ]);
    expect(oldSettlement).toMatchObject({
      current: false,
      complete: false,
      exact: false,
    });

    fireEvent.click(screen.getByTestId("load-pdf-document"));
    await expect(
      rendererHandles.at(-1)?.preparePage(0, 2),
    ).resolves.toMatchObject({
      current: true,
      complete: true,
      exact: true,
    });
    expect(pageShell(0).style.width).toBe("800px");
    expect(pageShell(0).style.height).toBe("1200px");
    releaseOldProxy();
    await act(async () => Promise.resolve());
  });
});
