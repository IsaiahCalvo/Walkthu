// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RawPdfAnnotation } from "./pdf-imported-annotations";
import { ImportedPdfAnnotationEditProvider } from "./pdf-imported-annotation-overlay-edit-context";
import {
  usePdfImportedAnnotations,
  type PdfAnnotationPage,
} from "./use-pdf-imported-annotations";

function page(
  getAnnotations: PdfAnnotationPage["getAnnotations"],
): PdfAnnotationPage {
  return {
    getAnnotations,
    getViewport: ({ scale }) => ({
      width: 100 * scale,
      height: 80 * scale,
      convertToViewportRectangle: ([x1, y1, x2, y2]) => [
        x1 * scale,
        y1 * scale,
        x2 * scale,
        y2 * scale,
      ],
      convertToViewportPoint: (x, y) => [x * scale, y * scale],
    }),
    getOperatorList: async () => ({ fnArray: [], argsArray: [] }),
    render: vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })),
  };
}

function HookHarness({
  pdfPage,
  floorId = "floor-1",
  pageIndex = 0,
  pageKey = "floor-1:0",
  retainAnnotationAppearances = true,
  appearanceCanvasRef,
  appearanceLoadPromiseRef,
}: {
  pdfPage: PdfAnnotationPage;
  floorId?: string;
  pageIndex?: number;
  pageKey?: string;
  retainAnnotationAppearances?: boolean;
  appearanceCanvasRef?: { current: HTMLCanvasElement | null };
  appearanceLoadPromiseRef?: { current: Promise<void> | null };
}) {
  const [appearanceLoadStatus, setAppearanceLoadStatus] = useState("idle");
  const [loadedLeft, setLoadedLeft] = useState<number | null>(null);
  const {
    ready,
    annotations,
    selectedAnnotationId,
    setAnnotations,
    setSelectedAnnotationId,
    setSelectedAnnotationIds,
    loadAnnotations,
    loadAnnotationAppearances,
    annotationAppearances,
  } = usePdfImportedAnnotations({
    floorId,
    pageIndex,
    pageKey,
    viewportScale: 2,
    retainAnnotationAppearances,
  });
  const firstAppearance = annotationAppearances.values().next().value;
  useEffect(() => {
    if (firstAppearance && appearanceCanvasRef) {
      appearanceCanvasRef.current = firstAppearance.canvas;
    }
  }, [appearanceCanvasRef, firstAppearance]);

  return (
    <div>
      <span data-testid="interaction-ready">{String(ready)}</span>
      <span data-testid="count">{annotations.length}</span>
      <span data-testid="first-left">{annotations[0]?.left ?? "none"}</span>
      <span data-testid="first-rotation">
        {annotations[0]?.rotation ?? "none"}
      </span>
      <span data-testid="first-hidden">
        {String(annotations[0]?.hidden ?? false)}
      </span>
      <span data-testid="first-revision">
        {annotations[0]?.editRevision ?? "none"}
      </span>
      <span data-testid="loaded-left">{loadedLeft ?? "none"}</span>
      <span data-testid="selected">{selectedAnnotationId ?? "none"}</span>
      <span data-testid="appearance-count">{annotationAppearances.size}</span>
      <span data-testid="appearance-id">
        {annotationAppearances.keys().next().value ?? "none"}
      </span>
      <span data-testid="appearance-width">
        {annotationAppearances.values().next().value?.canvas.width ?? "none"}
      </span>
      <span data-testid="appearance-load-status">{appearanceLoadStatus}</span>
      <button
        type="button"
        onClick={() => {
          void loadAnnotations(pdfPage).then((loaded) => {
            setLoadedLeft(loaded[0]?.left ?? null);
          });
        }}
      >
        Load
      </button>
      <button
        type="button"
        onClick={() =>
          setAnnotations([
            {
              id: "manual",
              subtype: "Text",
              label: "Manual",
              contents: "Manual",
              left: 1,
              top: 2,
              width: 3,
              height: 4,
              rotation: 0,
              originalRect: [1, 2, 3, 4],
              metadata: {},
            },
          ])
        }
      >
        Replace
      </button>
      <button type="button" onClick={() => setSelectedAnnotationId("manual")}>
        Select
      </button>
      <button
        type="button"
        onClick={() => setSelectedAnnotationIds(["existing", "new-primary"])}
      >
        Select multiple
      </button>
      <button
        type="button"
        onClick={() => {
          setAppearanceLoadStatus("loading");
          const promise = loadAnnotationAppearances(pdfPage);
          setAnnotations([
            {
              id: "ink-source-1",
              subtype: "Ink",
              label: "Newer local edit",
              contents: "Newer local edit",
              left: 7,
              top: 8,
              width: 9,
              height: 10,
              rotation: 0,
              sourceBox: { left: 20, top: 40, width: 40, height: 40 },
              originalRect: [7, 8, 16, 18],
              metadata: {},
            },
          ]);
          void promise.then(() => setAppearanceLoadStatus("settled"));
        }}
      >
        Reload appearance then edit
      </button>
      <button
        type="button"
        onClick={() => {
          setAppearanceLoadStatus("loading");
          const promise = loadAnnotationAppearances(pdfPage);
          if (appearanceLoadPromiseRef) {
            appearanceLoadPromiseRef.current = promise;
          }
          void promise.then(() => {
            setAppearanceLoadStatus("settled");
          });
        }}
      >
        Load appearances
      </button>
    </div>
  );
}

describe("usePdfImportedAnnotations", () => {
  it("does not report interaction ready until pending annotation work ends, including an empty page", async () => {
    let finish!: (value: RawPdfAnnotation[]) => void;
    const pending = new Promise<RawPdfAnnotation[]>(resolve => { finish = resolve; });
    render(<HookHarness pdfPage={page(() => pending)} />);
    fireEvent.click(screen.getByText("Load appearances"));
    expect(screen.getByTestId("interaction-ready").textContent).toBe("false");
    finish([]);
    await waitFor(() => expect(screen.getByTestId("interaction-ready").textContent).toBe("true"));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("loads and maps annotations once per page", async () => {
    const annotations: RawPdfAnnotation[] = [
      {
        rect: [10, 20, 30, 50],
        subtype: "FreeText",
        contentsObj: { str: "Panel note" },
      },
    ];
    const getAnnotations = vi.fn(async () => annotations);
    render(<HookHarness pdfPage={page(getAnnotations)} />);

    const loadButton = screen.getByRole("button", { name: "Load" });
    fireEvent.click(loadButton);
    fireEvent.click(loadButton);

    await waitFor(() => {
      expect(screen.getByTestId("count").textContent).toBe("1");
    });
    expect(getAnnotations).toHaveBeenCalledTimes(1);
    expect(getAnnotations).toHaveBeenCalledWith({ intent: "display" });
    expect(screen.getByTestId("first-left").textContent).toBe("20");
  });

  it("hydrates preloaded exact-scope edits without refetching annotation metadata", async () => {
    const walkthroughId = "11111111-1111-4111-8111-111111111111";
    const floorId = "22222222-2222-4222-8222-222222222222";
    const assetId = "33333333-3333-4333-8333-333333333333";
    const sourceAssetId = "44444444-4444-4444-8444-444444444444";
    const getAnnotations = vi.fn(async () => [
      {
        id: "ink-source-1",
        rect: [10, 20, 30, 40],
        subtype: "Ink",
        inkLists: [[10, 20, 30, 40]],
      },
    ]);
    render(
      <ImportedPdfAnnotationEditProvider
        walkthroughId={walkthroughId}
        floors={[
          {
            id: floorId,
            active_asset_id: assetId,
            floor_assets: [{ id: assetId, source_asset_id: sourceAssetId }],
          },
        ]}
        editsByAssetPage={{
          [`${assetId}:0`]: [
            {
              walkthroughId,
              floorId,
              assetId,
              sourceAssetId,
              pageIndex: 0,
              sourceId: "ink-source-1",
              box: {
                leftPct: 0.5,
                topPct: 0.25,
                widthPct: 0.2,
                heightPct: 0.25,
              },
              rotationDeg: 90,
              hidden: true,
              revision: 5,
              updatedAt: "2026-07-15T12:00:00.000Z",
            },
          ],
        }}
      >
        <HookHarness
          pdfPage={page(getAnnotations)}
          floorId={floorId}
          pageKey={`${floorId}:0`}
        />
      </ImportedPdfAnnotationEditProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Load" }));

    await waitFor(() => {
      expect(screen.getByTestId("first-left").textContent).toBe("100");
    });
    expect(screen.getByTestId("first-rotation").textContent).toBe("90");
    expect(screen.getByTestId("first-hidden").textContent).toBe("true");
    expect(screen.getByTestId("first-revision").textContent).toBe("5");
    expect(screen.getByTestId("loaded-left").textContent).toBe("100");
    expect(getAnnotations).toHaveBeenCalledTimes(1);
  });

  it("rehydrates cached annotation metadata when the exact edit scope arrives", async () => {
    const walkthroughId = "11111111-1111-4111-8111-111111111111";
    const floorId = "22222222-2222-4222-8222-222222222222";
    const assetId = "33333333-3333-4333-8333-333333333333";
    const sourceAssetId = "44444444-4444-4444-8444-444444444444";
    const getAnnotations = vi.fn(async () => [
      {
        id: "ink-source-1",
        rect: [10, 20, 30, 40] as [number, number, number, number],
        subtype: "Ink",
        inkLists: [[10, 20, 30, 40]],
      },
    ]);
    const pdfPage = page(getAnnotations);
    const editsByAssetPage = {
      [`${assetId}:0`]: [
        {
          walkthroughId,
          floorId,
          assetId,
          sourceAssetId,
          pageIndex: 0,
          sourceId: "ink-source-1",
          box: {
            leftPct: 0.5,
            topPct: 0.25,
            widthPct: 0.2,
            heightPct: 0.25,
          },
          rotationDeg: 90,
          hidden: false,
          revision: 5,
          updatedAt: "2026-07-15T12:00:00.000Z",
        },
      ],
    };
    const renderHarness = (activeAssetId: string | null) => (
      <ImportedPdfAnnotationEditProvider
        walkthroughId={walkthroughId}
        floors={[
          {
            id: floorId,
            active_asset_id: activeAssetId,
            floor_assets: [{ id: assetId, source_asset_id: sourceAssetId }],
          },
        ]}
        editsByAssetPage={editsByAssetPage}
      >
        <HookHarness
          pdfPage={pdfPage}
          floorId={floorId}
          pageKey={`${floorId}:0`}
        />
      </ImportedPdfAnnotationEditProvider>
    );
    const { rerender } = render(renderHarness(null));

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    await waitFor(() => {
      expect(screen.getByTestId("loaded-left").textContent).toBe("20");
    });

    rerender(renderHarness(assetId));
    fireEvent.click(screen.getByRole("button", { name: "Load" }));

    await waitFor(() => {
      expect(screen.getByTestId("first-left").textContent).toBe("100");
      expect(screen.getByTestId("loaded-left").textContent).toBe("100");
    });
    expect(getAnnotations).toHaveBeenCalledTimes(1);
  });

  it("allows retry after a failed load", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const getAnnotations = vi
      .fn<PdfAnnotationPage["getAnnotations"]>()
      .mockRejectedValueOnce(new Error("nope"))
      .mockResolvedValueOnce([
        { id: "annotation-1", rect: [1, 1, 3, 3], subtype: "FreeText" },
      ]);
    render(<HookHarness pdfPage={page(getAnnotations)} />);

    const loadButton = screen.getByRole("button", { name: "Load" });
    fireEvent.click(loadButton);
    await waitFor(() => {
      expect(warn).toHaveBeenCalledWith(
        "[pdf:annotations:load-failed]",
        expect.objectContaining({ pageKey: "floor-1:0" }),
      );
    });

    fireEvent.click(loadButton);
    await waitFor(() => {
      expect(screen.getByTestId("count").textContent).toBe("1");
    });
    expect(getAnnotations).toHaveBeenCalledTimes(2);
  });

  it("exposes annotation and selected-id setters for overlay edits", () => {
    render(<HookHarness pdfPage={page(vi.fn(async () => []))} />);

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    fireEvent.click(screen.getByRole("button", { name: "Select" }));

    expect(screen.getByTestId("count").textContent).toBe("1");
    expect(screen.getByTestId("selected").textContent).toBe("manual");
  });

  it("makes the latest added annotation the primary keyboard target", () => {
    render(<HookHarness pdfPage={page(vi.fn(async () => []))} />);

    fireEvent.click(screen.getByRole("button", { name: "Select multiple" }));

    expect(screen.getByTestId("selected").textContent).toBe("new-primary");
  });

  it("does not let async exact-scope hydration replace a newer local edit", async () => {
    const walkthroughId = "11111111-1111-4111-8111-111111111111";
    const floorId = "22222222-2222-4222-8222-222222222222";
    const assetId = "33333333-3333-4333-8333-333333333333";
    const sourceAssetId = "44444444-4444-4444-8444-444444444444";
    const pdfPage = page(
      vi.fn(async () => [
        {
          id: "ink-source-1",
          rect: [10, 20, 30, 40],
          subtype: "Ink",
          inkLists: [[10, 20, 30, 40]],
        },
      ]),
    );
    pdfPage.getOperatorList = vi.fn(async () => ({
      fnArray: [80, 81],
      argsArray: [["ink-source-1"], null],
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const renderHarness = (leftPct: number, revision: number) => (
      <ImportedPdfAnnotationEditProvider
        walkthroughId={walkthroughId}
        floors={[
          {
            id: floorId,
            active_asset_id: assetId,
            floor_assets: [{ id: assetId, source_asset_id: sourceAssetId }],
          },
        ]}
        editsByAssetPage={{
          [`${assetId}:0`]: [
            {
              walkthroughId,
              floorId,
              assetId,
              sourceAssetId,
              pageIndex: 0,
              sourceId: "ink-source-1",
              box: {
                leftPct,
                topPct: 0.25,
                widthPct: 0.2,
                heightPct: 0.25,
              },
              rotationDeg: 0,
              hidden: false,
              revision,
              updatedAt: `2026-07-15T20:0${revision}:00.000Z`,
            },
          ],
        }}
      >
        <HookHarness
          pdfPage={pdfPage}
          floorId={floorId}
          pageKey={`${floorId}:0`}
        />
      </ImportedPdfAnnotationEditProvider>
    );
    const { rerender } = render(renderHarness(0.5, 1));

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    await waitFor(() => {
      expect(screen.getByTestId("first-left").textContent).toBe("100");
    });

    rerender(renderHarness(0.6, 2));
    fireEvent.click(
      screen.getByRole("button", { name: "Reload appearance then edit" }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("appearance-load-status").textContent).toBe(
        "settled",
      );
      expect(screen.getByTestId("appearance-count").textContent).toBe("1");
    });
    expect(screen.getByTestId("first-left").textContent).toBe("7");
    expect(screen.getByTestId("appearance-id").textContent).toBe(
      "ink-source-1",
    );
  });

  it("does not start the bounded appearance pass until explicitly requested", async () => {
    const pdfPage = page(async () => [
      {
        id: "ink-source-1",
        rect: [0, 0, 10, 10],
        subtype: "Ink",
        inkLists: [[0, 0, 10, 10]],
      },
    ]);
    pdfPage.getOperatorList = vi.fn(async () => ({
      fnArray: [80, 81],
      argsArray: [["ink-source-1"], null],
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    render(<HookHarness pdfPage={pdfPage} />);

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("1"));
    expect(pdfPage.getOperatorList).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Load appearances" }));
    await waitFor(() =>
      expect(screen.getByTestId("appearance-count").textContent).toBe("1"),
    );
    expect(pdfPage.getOperatorList).toHaveBeenCalledTimes(1);
  });

  it("allows appearance loading to retry after annotation metadata fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const getAnnotations = vi
      .fn<PdfAnnotationPage["getAnnotations"]>()
      .mockRejectedValueOnce(new Error("temporary metadata failure"))
      .mockResolvedValueOnce([
        {
          id: "ink-source-1",
          rect: [0, 0, 10, 10],
          subtype: "Ink",
          inkLists: [[0, 0, 10, 10]],
        },
      ]);
    const pdfPage = page(getAnnotations);
    pdfPage.getOperatorList = vi.fn(async () => ({
      fnArray: [80, 81],
      argsArray: [["ink-source-1"], null],
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    render(<HookHarness pdfPage={pdfPage} />);

    const button = screen.getByRole("button", { name: "Load appearances" });
    fireEvent.click(button);
    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith(
        "[pdf:annotations:load-failed]",
        expect.objectContaining({ pageKey: "floor-1:0" }),
      ),
    );

    fireEvent.click(button);
    await waitFor(() =>
      expect(screen.getByTestId("appearance-count").textContent).toBe("1"),
    );
    expect(getAnnotations).toHaveBeenCalledTimes(2);
    expect(pdfPage.getOperatorList).toHaveBeenCalledTimes(1);
  });

  it("allows appearance loading to retry after cancellation", async () => {
    const pdfPage = page(async () => [
      {
        id: "ink-source-1",
        rect: [0, 0, 10, 10],
        subtype: "Ink",
        inkLists: [[0, 0, 10, 10]],
      },
    ]);
    const canceled = new Error("canceled");
    canceled.name = "AbortError";
    pdfPage.getOperatorList = vi
      .fn<PdfAnnotationPage["getOperatorList"]>()
      .mockRejectedValueOnce(canceled)
      .mockResolvedValueOnce({
        fnArray: [80, 81],
        argsArray: [["ink-source-1"], null],
      });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    render(<HookHarness pdfPage={pdfPage} />);

    const button = screen.getByRole("button", { name: "Load appearances" });
    fireEvent.click(button);
    await waitFor(() => expect(pdfPage.getOperatorList).toHaveBeenCalledTimes(1));

    fireEvent.click(button);
    await waitFor(() =>
      expect(screen.getByTestId("appearance-count").textContent).toBe("1"),
    );
    expect(pdfPage.getOperatorList).toHaveBeenCalledTimes(2);
  });

  it("releases offscreen appearance canvases and reloads them without refetching metadata", async () => {
    const getAnnotations = vi.fn(async () => [
      {
        id: "ink-source-1",
        rect: [0, 0, 10, 10],
        subtype: "Ink",
        inkLists: [[0, 0, 10, 10]],
      },
    ]);
    const pdfPage = page(getAnnotations);
    pdfPage.getOperatorList = vi.fn(async () => ({
      fnArray: [80, 81],
      argsArray: [["ink-source-1"], null],
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const appearanceCanvasRef: { current: HTMLCanvasElement | null } = {
      current: null,
    };

    const { rerender } = render(
      <HookHarness
        pdfPage={pdfPage}
        retainAnnotationAppearances
        appearanceCanvasRef={appearanceCanvasRef}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Load appearances" }));
    await waitFor(() => {
      expect(screen.getByTestId("appearance-count").textContent).toBe("1");
      expect(appearanceCanvasRef.current).not.toBeNull();
    });
    const retainedWidth = Number(
      screen.getByTestId("appearance-width").textContent,
    );
    expect(retainedWidth).toBeGreaterThan(0);
    expect(appearanceCanvasRef.current?.width).toBe(retainedWidth);

    rerender(
      <HookHarness
        pdfPage={pdfPage}
        retainAnnotationAppearances={false}
        appearanceCanvasRef={appearanceCanvasRef}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("appearance-count").textContent).toBe("0"),
    );
    expect(appearanceCanvasRef.current?.width).toBe(0);
    expect(appearanceCanvasRef.current?.height).toBe(0);

    rerender(
      <HookHarness
        pdfPage={pdfPage}
        retainAnnotationAppearances
        appearanceCanvasRef={appearanceCanvasRef}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Load appearances" }));
    await waitFor(() =>
      expect(screen.getByTestId("appearance-count").textContent).toBe("1"),
    );
    expect(getAnnotations).toHaveBeenCalledTimes(1);
    expect(pdfPage.getOperatorList).toHaveBeenCalledTimes(2);
  });

  it("does not retain appearances when metadata finishes after the page goes offscreen", async () => {
    let resolveAnnotations: (annotations: RawPdfAnnotation[]) => void = () => {};
    const getAnnotations = vi.fn(
      () =>
        new Promise<RawPdfAnnotation[]>((resolve) => {
          resolveAnnotations = resolve;
        }),
    );
    const pdfPage = page(getAnnotations);
    pdfPage.getOperatorList = vi.fn(async () => ({
      fnArray: [80, 81],
      argsArray: [["ink-source-1"], null],
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);

    const { rerender } = render(
      <HookHarness pdfPage={pdfPage} retainAnnotationAppearances />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Load appearances" }));
    await waitFor(() => expect(getAnnotations).toHaveBeenCalledTimes(1));

    rerender(
      <HookHarness
        pdfPage={pdfPage}
        retainAnnotationAppearances={false}
      />,
    );
    resolveAnnotations([
      {
        id: "ink-source-1",
        rect: [0, 0, 10, 10],
        subtype: "Ink",
        inkLists: [[0, 0, 10, 10]],
      },
    ]);

    await waitFor(() =>
      expect(screen.getByTestId("appearance-load-status").textContent).toBe(
        "settled",
      ),
    );
    expect(pdfPage.getOperatorList).not.toHaveBeenCalled();
    expect(screen.getByTestId("appearance-count").textContent).toBe("0");
  });

  it("cancels appearance work when the page unmounts during metadata loading", async () => {
    let resolveAnnotations: (annotations: RawPdfAnnotation[]) => void = () => {};
    const getAnnotations = vi.fn(
      () =>
        new Promise<RawPdfAnnotation[]>((resolve) => {
          resolveAnnotations = resolve;
        }),
    );
    const pdfPage = page(getAnnotations);
    pdfPage.getOperatorList = vi.fn(async () => ({
      fnArray: [80, 81],
      argsArray: [["ink-source-1"], null],
    }));
    const appearanceLoadPromiseRef: { current: Promise<void> | null } = {
      current: null,
    };

    const { unmount } = render(
      <HookHarness
        pdfPage={pdfPage}
        appearanceLoadPromiseRef={appearanceLoadPromiseRef}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Load appearances" }));
    await waitFor(() => expect(getAnnotations).toHaveBeenCalledTimes(1));

    unmount();
    resolveAnnotations([
      {
        id: "ink-source-1",
        rect: [0, 0, 10, 10],
        subtype: "Ink",
        inkLists: [[0, 0, 10, 10]],
      },
    ]);
    await appearanceLoadPromiseRef.current;

    expect(pdfPage.getOperatorList).not.toHaveBeenCalled();
    expect(pdfPage.render).not.toHaveBeenCalled();
  });
});

import {renderHook,act} from '@testing-library/react';
import {PDFDocument,PDFName} from 'pdf-lib';
it('reads original IC fill and CA opacity from cached PDF bytes when PDF.js omits them',async()=>{
 const document=await PDFDocument.create(),pdf=document.addPage([100,80]);const ref=document.context.register(document.context.obj({Type:'Annot',Subtype:'Square',Rect:[10,10,30,30],C:[0,0,1],IC:[.8,.9,1],CA:.6,BS:{W:3}}));pdf.node.set(PDFName.of('Annots'),document.context.obj([ref]));const bytes=await document.save();const cacheDocument={getPage:async()=>({cleanup:()=>{}}),getData:vi.fn(async()=>bytes)};
 const pdfPage=page(async()=>[{id:`${ref.objectNumber}R`,subtype:'Square',rect:[10,10,30,30],color:new Uint8ClampedArray([0,0,255]),borderStyle:{width:3}}]);const hook=renderHook(()=>usePdfImportedAnnotations({cacheDocument,floorId:'f',pageIndex:0,pageKey:'f:0',viewportScale:1}));
 await act(()=>hook.result.current.loadAnnotations(pdfPage));expect(hook.result.current.annotations[0]).toMatchObject({metadata:{fillColor:'#cce6ff'},sourceOpacity:.6});expect(cacheDocument.getData).toHaveBeenCalledTimes(1);hook.unmount();const remounted=renderHook(()=>usePdfImportedAnnotations({cacheDocument,floorId:'f',pageIndex:0,pageKey:'f:0',viewportScale:1}));await act(()=>remounted.result.current.loadAnnotations(pdfPage));expect(remounted.result.current.annotations[0]).toMatchObject({metadata:{fillColor:'#cce6ff'},sourceOpacity:.6});expect(cacheDocument.getData).toHaveBeenCalledTimes(1);
});
it.each([[1,1],[.6,.6],[.6,.3]])('hydrates source opacity %s while retaining saved copy opacity %s on reload',async (opacity,savedOpacity)=>{
 const wid='11111111-1111-4111-8111-111111111111',fid='22222222-2222-4222-8222-222222222222',aid='33333333-3333-4333-8333-333333333333',sid='44444444-4444-4444-8444-444444444444';const doc=await PDFDocument.create();const original=doc.addPage([100,80]);doc.addPage([100,80]);const ref=doc.context.register(doc.context.obj({Type:'Annot',Subtype:'FreeText',Rect:[10,10,30,30],CA:opacity}));original.node.set(PDFName.of('Annots'),doc.context.obj([ref]));const bytes=await doc.save(),sourceId=`${ref.objectNumber}R`,cacheDocument={getPage:async()=>({cleanup:()=>{}}),getData:vi.fn(async()=>bytes)};
 const copy={sourceId:'copy:11111111-1111-4111-8111-111111111111',copySourceId:sourceId,copyOrigin:{walkthroughId:wid,floorId:fid,assetId:aid,sourceAssetId:sid,sourcePageIndex:0,annotation:{id:sourceId,subtype:'FreeText',label:'Source AP',contents:'Distinctive original text',left:10,top:10,width:20,height:20,rotation:0,originalRect:[10,10,30,30],metadata:{hasAppearance:true}}},style:{opacity:savedOpacity,order:1024,locked:false},box:{leftPct:.1,topPct:.1,widthPct:.2,heightPct:.2},rotationDeg:0,hidden:false,revision:1,updatedAt:'2026-10-25T00:00:00Z',walkthroughId:wid,floorId:fid,assetId:aid,sourceAssetId:sid,pageIndex:1};
 const wrapper=({children}:{children:import('react').ReactNode})=><ImportedPdfAnnotationEditProvider walkthroughId={wid} floors={[{id:fid,active_asset_id:aid,floor_assets:[{id:aid,source_asset_id:sid}]}]} editsByAssetPage={{[`${aid}:1`]:[copy]}}>{children}</ImportedPdfAnnotationEditProvider>;
 const hook=renderHook(()=>usePdfImportedAnnotations({cacheDocument,floorId:fid,pageIndex:1,pageKey:`${fid}:1`,viewportScale:1}),{wrapper});await act(()=>hook.result.current.loadAnnotations(page(async()=>[])));expect(hook.result.current.annotations[0]).toMatchObject({id:copy.sourceId,sourceOpacity:opacity,style:{opacity:savedOpacity}});expect(importedPdfPaintOverrides(hook.result.current.annotations[0]!.style,hook.result.current.annotations[0]!.sourceOpacity).opacity).toBe(opacity===savedOpacity?undefined:savedOpacity);expect(cacheDocument.getData).toHaveBeenCalledTimes(1);
});

import {importedPdfPaintOverrides} from "@/lib/imported-pdf-paint-overrides";
