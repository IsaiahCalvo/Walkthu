// @vitest-environment jsdom

import { PDFDocument } from "pdf-lib";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { PdfPrintItem } from "./pdf-print-item";
import { usePublishExportPages } from "./export-pages";
import { resolveActivePdfFloor } from "./export-plans";
import type { SheetEntry } from "./floor-rail-model";
import { usePdfExport } from "./use-pdf-export";
import { PDF_EXPORT_LIMITS } from "@/lib/pdf-export/limits";
import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";

const mocks = vi.hoisted(() => ({
  snapshot: vi.fn(),
  importedSnapshot: vi.fn(),
  nodeSnapshot: vi.fn(),
  exportPdf: vi.fn(),
  printPdf: vi.fn(),
  client: {},
  transport: {
    supabaseUrl: "https://example.supabase.co",
    publishableKey: "publishable-key",
    accessToken: "access-token",
  },
  createTransport: vi.fn(),
  deliver: vi.fn(),
  walkOnDevice: vi.fn(),
  photos: vi.fn(async () => ({ photos: new Map(), leftOut: new Map() })),
}));

vi.mock("@/lib/desktop/walk-on-device", () => ({ walkOnDevice: mocks.walkOnDevice }));
vi.mock("@/lib/walk-note", () => ({ loadWalkNote: async () => "Bring a ladder" }));
vi.mock("@/lib/node-photo-export", () => ({ loadNodeExportPhotos: mocks.photos }));

vi.mock("@/utils/supabase/client", () => ({ createClient: () => mocks.client }));
vi.mock("@/lib/pdf-export/annotation-snapshot", () => ({
  fetchConfirmedFloorAnnotationSnapshot: (...args: unknown[]) => mocks.snapshot(...args),
}));
vi.mock("@/lib/pdf-export/imported-edit-snapshot", () => ({
  fetchConfirmedImportedPdfAnnotationEditSnapshot: (...args: unknown[]) =>
    mocks.importedSnapshot(...args),
}));
vi.mock("@/lib/pdf-export/node-snapshot", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/pdf-export/node-snapshot")>();
  return {
    ...actual,
    fetchConfirmedFloorNodeSnapshot: (...args: unknown[]) => mocks.nodeSnapshot(...args),
  };
});
vi.mock("@/lib/pdf-export/download-export", () => ({
  exportAndDownloadPdf: (...args: unknown[]) => mocks.exportPdf(...args),
  exportAndPrintPdf: (...args: unknown[]) => mocks.printPdf(...args),
  buildAnnotatedPdfBlob: (...args: unknown[]) => mocks.exportPdf(...args),
  exportFileName: (name: string) => `${name}.pdf`,
  triggerBrowserDownload: (...args: unknown[]) => mocks.deliver("download", ...args),
  printPdfBlob: (...args: unknown[]) => mocks.deliver("print", ...args),
}));
vi.mock("@/lib/pdf-export/snapshot-stream", () => ({
  createPdfExportSnapshotTransport: (...args: unknown[]) =>
    mocks.createTransport(...args),
}));

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorA = "00000000-0000-4000-8000-000000000020";
const floorB = "00000000-0000-4000-8000-000000000021";
const points = [{ xPct: 0, yPct: 0 }, { xPct: 1, yPct: 1 }];

function pdfFloor(
  id: string,
  assetId: string,
  sourceAssetId: string | null = `${assetId}-source`,
): FloorRecord {
  return {
    id,
    name: id === floorA ? "A" : "B",
    level_index: 0,
    active_asset_id: assetId,
    floor_assets: [{ id: assetId, kind: "floorplan", format: "pdf", storage_path: `${id}.pdf`, original_filename: `${id}.pdf`, width: null, height: null, source_asset_id: sourceAssetId }],
  };
}

function confirmedRecord(floorId: string) {
  return {
    id: "00000000-0000-4000-8000-000000000030",
    walkthroughId,
    floorId,
    pageIndex: 0,
    kind: "pen" as const,
    stroke: { points, geometry: { type: "centerline" as const, segments: [points] }, color: "#000000", opacity: 1, widthPx: 2 },
    revision: 1,
  };
}

/** A walk of one plan. */
function view(isActive: boolean, floorId: string | null) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId, isActive }}>
      <PdfExportButton walkthroughId={walkthroughId} floors={floorId ? [pdfFloor(floorId, floorId === floorA ? "asset-a" : "asset-b")] : []} activeFloorId={floorId} title="Walk" />
    </ViewerActiveStateProvider>
  );
}

function printView() {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>
      <PdfPrintItem walkthroughId={walkthroughId} floors={[pdfFloor(floorA, "asset-a")]} activeFloorId={floorA} title="Walk" />
    </ViewerActiveStateProvider>
  );
}

function cachedViews(active: "a" | "b") {
  return (
    <>
      <ViewerActiveStateProvider
        value={{ walkthroughId, isActive: active === "a" }}
      >
        <PdfExportButton
          walkthroughId={walkthroughId}
          floors={[pdfFloor(floorA, "asset-a")]}
          activeFloorId={floorA}
          title="Walk"
        />
      </ViewerActiveStateProvider>
      <ViewerActiveStateProvider
        value={{ walkthroughId, isActive: active === "b" }}
      >
        <PdfExportButton
          walkthroughId={walkthroughId}
          floors={[pdfFloor(floorB, "asset-b")]}
          activeFloorId={floorB}
          title="Walk"
        />
      </ViewerActiveStateProvider>
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.snapshot.mockReset();
  mocks.importedSnapshot.mockReset();
  mocks.nodeSnapshot.mockReset();
  mocks.exportPdf.mockReset();
  mocks.printPdf.mockReset();
  mocks.createTransport.mockReset();
  mocks.deliver.mockReset();
  mocks.photos.mockClear();
});

// Loaded on first use. Loaded here, so the first test's wait doesn't depend on
// how fast this machine imports it.
beforeAll(async () => {
  await import("@/lib/send-waiting-work");
});

beforeEach(() => {
  mocks.importedSnapshot.mockResolvedValue([]);
  mocks.nodeSnapshot.mockResolvedValue([]);
  mocks.createTransport.mockResolvedValue(mocks.transport);
});

/** The export as Export PDF's dialog runs it, with its state on screen. */
function PdfExportButton(props: Parameters<typeof usePdfExport>[0]) {
  const { status, error, canExport, exportWalk } = usePdfExport(props);
  if (!canExport) return null;
  return (
    <>
      <button type="button" data-testid="pdf-export-button" disabled={status === "working"} onClick={() => void exportWalk("download")}>
        {status === "working" ? "Exporting..." : "Export PDF"}
      </button>
      {status === "error" && error ? <span data-testid="pdf-export-error" role="alert">{error}</span> : null}
    </>
  );
}

describe("usePdfExport", () => {
  it("uses the active asset id as canonical source identity when source_asset_id is null", () => {
    expect(
      resolveActivePdfFloor(
        [pdfFloor(floorA, "asset-a", null)],
        floorA,
        "Walk",
      ),
    ).toMatchObject({ assetId: "asset-a", sourceAssetId: "asset-a" });
  });

  it("uses the current walk title after rename instead of the original uploaded filename (#376)", () => {
    const singlePlan = pdfFloor(floorA, "asset-a");
    singlePlan.name = "Old Plan Name";
    singlePlan.floor_assets[0]!.original_filename = "Pass14 Delete QA.pdf";
    expect(
      resolveActivePdfFloor([singlePlan], floorA, "Zorvel Renamed Walk"),
    ).toMatchObject({ fileName: "Zorvel Renamed Walk" });

    const secondPlan = pdfFloor(floorB, "asset-b");
    secondPlan.name = "Quokka Roof";
    expect(
      resolveActivePdfFloor([singlePlan, secondPlan], floorB, "Zorvel Renamed Walk"),
    ).toMatchObject({ fileName: "Zorvel Renamed Walk - Quokka Roof" });
  });

  it("includes confirmed floor Nodes as pin and text annotations in Export PDF (#369)", async () => {
    mocks.snapshot.mockResolvedValue([]);
    mocks.nodeSnapshot.mockResolvedValue([
      {
        id: "00000000-0000-4000-8000-000000000099",
        walkthroughId,
        floorId: floorA,
        pageIndex: 0,
        title: "Lobby Cam",
        xPct: 0.25,
        yPct: 0.4,
        categoryName: "Camera",
        color: "#1D4ED8",
        building: "Zephyr Hall",
        wing: "North",
        floorLabel: "Level 1",
        location: null,
      },
    ]);
    mocks.exportPdf.mockResolvedValue({
      blob: new Blob(),
      fileName: "Walk-annotated.pdf",
      written: 2,
      removed: 0,
      updated: 0,
    });
    render(view(true, floorA));
    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() => expect(mocks.exportPdf).toHaveBeenCalledTimes(1));
    const call = mocks.exportPdf.mock.calls[0]![0];
    expect(call.annotationsByPage[1]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "circle", id: "node-pin-00000000-0000-4000-8000-000000000099" }),
        expect.objectContaining({
          type: "text",
          id: "node-label-00000000-0000-4000-8000-000000000099",
          value: "Lobby Cam (Camera)\nZephyr Hall · North · Level 1",
        }),
      ]),
    );
  });

  it("renders only for the exact active viewer of a walk with a file", () => {
    const { rerender } = render(view(false, floorA));
    expect(screen.queryByTestId("pdf-export-button")).toBeNull();
    rerender(view(true, null));
    expect(screen.queryByTestId("pdf-export-button")).toBeNull();
    rerender(view(true, floorB));
    expect(screen.getByTestId("pdf-export-button")).toBeTruthy();
  });

  it("is a shared menu row in the share menu, with the shared hover and no fill of its own", () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>
        <PdfPrintItem walkthroughId={walkthroughId} floors={[pdfFloor(floorA, "asset-a")]} activeFloorId={floorA} title="Walk" />
      </ViewerActiveStateProvider>,
    );
    const row = screen.getByRole("menuitem", { name: "Print…" });
    // Survey's menu row (13px, 10px inset), hovering like the share menu's other rows.
    expect(row.className).toContain("menu-row");
    expect(row.className).not.toContain("hover:bg-");
    expect(row.className).not.toContain("bg-[var(--bg-elev-1)]");
  });

  it("loads confirmed state and exports it", async () => {
    mocks.snapshot.mockResolvedValue([confirmedRecord(floorB)]);
    const importedEdit = {
      walkthroughId,
      floorId: floorB,
      assetId: "asset-b",
      sourceAssetId: "asset-b-source",
      pageIndex: 0,
      sourceId: "12R",
      box: { leftPct: 0.1, topPct: 0.1, widthPct: 0.2, heightPct: 0.2 },
      rotationDeg: 0,
      hidden: true,
      revision: 1,
      updatedAt: "2026-07-15T20:00:00.000Z",
    };
    mocks.importedSnapshot.mockResolvedValue([importedEdit]);
    mocks.exportPdf.mockResolvedValue({
      blob: new Blob(),
      fileName: "b.pdf",
      written: 1,
      removed: 0,
      updated: 0,
    });
    render(view(true, floorB));
    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() => expect(mocks.exportPdf).toHaveBeenCalledTimes(1));
    expect(mocks.createTransport).toHaveBeenCalledWith({
      client: mocks.client,
      signal: expect.any(AbortSignal),
    });
    expect(mocks.snapshot).toHaveBeenCalledWith(expect.objectContaining({ walkthroughId, floorId: floorB, transport: mocks.transport }));
    expect(mocks.importedSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        walkthroughId,
        floorId: floorB,
        assetId: "asset-b",
        sourceAssetId: "asset-b-source",
        transport: mocks.transport,
      }),
    );
    expect(mocks.exportPdf).toHaveBeenCalledWith(expect.objectContaining({
      sourceUrl: floorAssetFileProxyUrl({ id: "asset-b", storage_path: `${floorB}.pdf` }),
      annotationsByPage: { 1: [expect.objectContaining({ id: confirmedRecord(floorB).id })] },
      importedEdits: [importedEdit],
    }));
  });

  it("prints the same marked-up PDF instead of downloading it", async () => {
    mocks.snapshot.mockResolvedValue([confirmedRecord(floorB)]);
    mocks.importedSnapshot.mockResolvedValue([]);
    mocks.printPdf.mockResolvedValue({
      blob: new Blob(),
      fileName: "b.pdf",
      written: 1,
      removed: 0,
      updated: 0,
    });
    render(
      <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>
        <PdfPrintItem walkthroughId={walkthroughId} floors={[pdfFloor(floorB, "asset-b")]} activeFloorId={floorB} title="Walk" />
      </ViewerActiveStateProvider>,
    );
    expect(screen.getByRole("menuitem", { name: "Print…" })).toBeTruthy();
    fireEvent.click(screen.getByTestId("pdf-print-button"));
    await waitFor(() => expect(mocks.printPdf).toHaveBeenCalledTimes(1));
    expect(mocks.exportPdf).not.toHaveBeenCalled();
    expect(mocks.printPdf).toHaveBeenCalledWith(expect.objectContaining({
      sourceUrl: floorAssetFileProxyUrl({ id: "asset-b", storage_path: `${floorB}.pdf` }),
      annotationsByPage: { 1: [expect.objectContaining({ id: confirmedRecord(floorB).id })] },
    }));
  });

  it("sequentially enforces one combined byte budget across both loaders", async () => {
    let resolveSaved: (() => void) | null = null;
    let savedBudget: { consumeJson(value: unknown): void } | undefined;
    let importedBudget: { consumeJson(value: unknown): void } | undefined;
    const first = "a".repeat(
      PDF_EXPORT_LIMITS.maxSnapshotJsonBytes / 2 - 16,
    );
    const second = "b".repeat(
      PDF_EXPORT_LIMITS.maxSnapshotJsonBytes / 2 + 16,
    );
    mocks.snapshot.mockImplementation(
      ({ byteBudget }: { byteBudget: typeof savedBudget }) => {
        savedBudget = byteBudget;
        byteBudget?.consumeJson(first);
        return new Promise((resolve) => {
          resolveSaved = () => resolve([confirmedRecord(floorA)]);
        });
      },
    );
    mocks.importedSnapshot.mockImplementation(
      ({ byteBudget }: { byteBudget: typeof importedBudget }) => {
        importedBudget = byteBudget;
        byteBudget?.consumeJson(second);
        return Promise.resolve([]);
      },
    );
    render(view(true, floorA));

    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() => expect(mocks.snapshot).toHaveBeenCalledTimes(1));
    expect(mocks.importedSnapshot).not.toHaveBeenCalled();
    await act(async () => {
      (resolveSaved as (() => void) | null)?.();
    });

    await waitFor(() =>
      expect(screen.getByTestId("pdf-export-error").textContent).toContain(
        "snapshot data is too large",
      ),
    );
    expect(mocks.importedSnapshot).toHaveBeenCalledTimes(1);
    expect(importedBudget).toBe(savedBudget);
    expect(mocks.exportPdf).not.toHaveBeenCalled();
  });

  it("aborts without downloading when the cached viewer becomes inactive", async () => {
    let signal: AbortSignal | null = null;
    mocks.snapshot.mockImplementation(({ signal: nextSignal }: { signal: AbortSignal }) => {
      signal = nextSignal;
      return new Promise(() => {});
    });
    const { rerender } = render(view(true, floorA));
    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() => expect(signal).not.toBeNull());
    rerender(view(false, floorA));
    expect((signal as AbortSignal | null)?.aborted).toBe(true);
    expect(mocks.exportPdf).not.toHaveBeenCalled();
  });

  it("isolates two cached viewers and aborts only the viewer losing ownership", async () => {
    let floorASignal: AbortSignal | null = null;
    mocks.snapshot.mockImplementation(
      ({ floorId, signal }: { floorId: string; signal: AbortSignal }) => {
        if (floorId === floorA) {
          floorASignal = signal;
          return new Promise(() => {});
        }
        return Promise.resolve([confirmedRecord(floorB)]);
      },
    );
    mocks.exportPdf.mockResolvedValue({
      blob: new Blob(),
      fileName: "b.pdf",
      written: 1,
      removed: 0,
      updated: 0,
    });

    const { rerender } = render(cachedViews("a"));
    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() => expect(floorASignal).not.toBeNull());

    rerender(cachedViews("b"));
    expect((floorASignal as AbortSignal | null)?.aborted).toBe(true);
    expect(mocks.exportPdf).not.toHaveBeenCalled();
    expect(screen.getByTestId("pdf-export-button").textContent).toContain(
      "Export PDF",
    );

    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() => expect(mocks.exportPdf).toHaveBeenCalledTimes(1));
    expect(mocks.exportPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceUrl: floorAssetFileProxyUrl({
          id: "asset-b",
          storage_path: `${floorB}.pdf`,
        }),
      }),
    );
  });

  // KAL-1005: closing the Share menu, or the first file's end closing it,
  // dropped the export without a word.
  it("finishes a print whose menu closed, and says it is still going when opened again", async () => {
    let answer!: (records: unknown[]) => void;
    let signal: AbortSignal | null = null;
    mocks.snapshot.mockImplementation((request: { signal: AbortSignal }) => {
      signal = request.signal;
      return new Promise((resolve) => { answer = resolve; });
    });
    mocks.printPdf.mockResolvedValue({ blob: new Blob(), fileName: "a.pdf", written: 1, removed: 0, updated: 0 });

    const first = render(printView());
    fireEvent.click(screen.getByTestId("pdf-print-button"));
    await waitFor(() => expect(signal).not.toBeNull());
    first.unmount();
    expect((signal as AbortSignal | null)?.aborted).toBe(false);

    render(printView());
    expect(screen.getByTestId("pdf-print-button").textContent).toContain("Preparing to print");
    await act(async () => answer([confirmedRecord(floorA)]));
    await waitFor(() => expect(mocks.printPdf).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("pdf-print-button").textContent).toBe("Print…"));
  });

  it("says why when the file fails after its menu closed", async () => {
    const toasts: string[] = [];
    const onToast = (event: Event) => toasts.push((event as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener("app-toast", onToast);
    let fail!: (error: Error) => void;
    mocks.snapshot.mockImplementation(() => new Promise((_resolve, reject) => { fail = reject; }));
    const { unmount } = render(printView());
    fireEvent.click(screen.getByTestId("pdf-print-button"));
    await waitFor(() => expect(mocks.snapshot).toHaveBeenCalled());
    unmount();
    await act(async () => fail(new Error("no")));
    await waitFor(() => expect(toasts).toEqual(["Could not export this PDF. Try again."]));
    window.removeEventListener("app-toast", onToast);
  });

  // KAL-1005: PowerPoint has slides for the notes, so its plan pages carry none.
  it("leaves the Node notes pages out of PowerPoint's plan", async () => {
    mocks.snapshot.mockResolvedValue([]);
    const { result } = renderHook(
      () => usePdfExport({ walkthroughId, floors: [pdfFloor(floorA, "asset-a")], activeFloorId: floorA, title: "Walk" }),
      { wrapper: ({ children }) => (
        <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>{children}</ViewerActiveStateProvider>
      ) },
    );
    for (const mode of ["build", "slides"] as const) {
      await act(async () => void (await result.current.exportActiveFloor(mode)));
    }
    expect(mocks.nodeSnapshot.mock.calls.map(([request]) => request.includeNotes)).toEqual([true, false]);
  });

  // KAL-1017: with no internet every export failed, though the desktop app keeps the whole walk.
  it("makes the PDF from the walk kept on this device when no answer comes", async () => {
    mocks.snapshot.mockRejectedValue(new TypeError("Failed to fetch"));
    mocks.exportPdf.mockResolvedValue({ blob: new Blob(), fileName: "a.pdf", written: 1, removed: 0, updated: 0 });
    const node = { id: "n1", floor_id: floorA, title: "Camera 1", nodeTypeId: null, pageIndex: 0, xPct: 0.5, yPct: 0.5, updated_at: "" };
    mocks.walkOnDevice.mockResolvedValue({
      walk: {
        id: walkthroughId, name: "Walk", floors: [pdfFloor(floorA, "asset-a")], nodes: [node], nodeTypes: [], nodeMedia: {}, nodeAudio: {},
        nodeNotes: { n1: { id: "note", node_id: "n1", text: "Behind the door" } }, walkthroughNotes: null,
        annotationsByPage: { [`${floorA}:0`]: [{ ...confirmedRecord(floorA), floor_id: floorA, updated_at: "" }] },
      },
      file: async (at: string) => (at === `${floorA}.pdf` ? new Blob(["plan"]) : null),
    });
    const { result } = renderHook(
      () => usePdfExport({ walkthroughId, floors: [pdfFloor(floorA, "asset-a")], activeFloorId: floorA, title: "Walk" }),
      { wrapper: ({ children }) => (
        <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>{children}</ViewerActiveStateProvider>
      ) },
    );
    for (const mode of ["build", "slides"] as const) {
      await act(async () => void (await result.current.exportActiveFloor(mode)));
    }
    const [pdf, slides] = mocks.exportPdf.mock.calls.map(([input]) => input);
    expect(new TextDecoder().decode(pdf.sourceBytes)).toBe("plan");
    expect(pdf.annotationsByPage[1][0]).toMatchObject({ type: "ink" });
    expect(JSON.stringify(pdf.annotationsByPage)).toContain("Behind the door");
    expect(JSON.stringify(slides.annotationsByPage)).toContain("Camera 1");
    expect(JSON.stringify(slides.annotationsByPage)).not.toContain("Behind the door");
  });

  // KAL-1005: the PDF saved to OneDrive or Google Drive had no Node photos and no walk note.
  it("puts in a PDF saved to a cloud folder what Download PDF puts in", async () => {
    mocks.snapshot.mockResolvedValue([]);
    mocks.nodeSnapshot.mockImplementation(async () => [{ id: "node-1" }]);
    mocks.exportPdf.mockResolvedValue({ blob: new Blob(), fileName: "a.pdf", written: 0, removed: 0, updated: 0 });
    const { result } = renderHook(
      () => usePdfExport({ walkthroughId, floors: [pdfFloor(floorA, "asset-a")], activeFloorId: floorA, title: "Walk" }),
      { wrapper: ({ children }) => (
        <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>{children}</ViewerActiveStateProvider>
      ) },
    );
    for (const mode of ["download", "save"] as const) await act(async () => void (await result.current.exportWalk(mode)));
    await act(async () => void (await result.current.exportActiveFloor("build")));
    const [download, save, build] = mocks.exportPdf.mock.calls.map(([request]) => request);
    expect(download.walkNote).toBe("Bring a ladder");
    expect(save.walkNote).toBe("Bring a ladder");
    expect(build.walkNote).toBeUndefined();
    expect(mocks.photos).toHaveBeenCalledTimes(2);
  });

  // KAL-1017: "All pages" was only the plan on screen.
  describe("a walk of several plans", () => {
    const floors = [pdfFloor(floorA, "asset-a"), pdfFloor(floorB, "asset-b")];
    // B's page was dragged between A's two.
    const entries = [[floorA, 0], [floorB, 0], [floorA, 1]].map(([floorId, pageIndex]) => ({
      key: `${floorId}:${pageIndex}`, floorId, pageIndex,
    })) as unknown as SheetEntry[];
    const setUp = async () => {
      mocks.snapshot.mockResolvedValue([]);
      mocks.exportPdf.mockImplementation(async (request: { pageLayout: { floorId: string; pages?: number[] } }) => {
        const doc = await PDFDocument.create();
        // A's pages are 101 and 102 wide, B's is 201, a notes page 900.
        const own = request.pageLayout.floorId === floorA ? [101, 102] : [201];
        const pages = request.pageLayout.pages?.map((page) => own[page - 1]!) ?? own;
        for (const width of [...pages, 900]) doc.addPage([width, 100]);
        return { blob: new Blob([(await doc.save()) as BlobPart]), fileName: "part.pdf" };
      });
      const { result } = renderHook(
        () => {
          usePublishExportPages(walkthroughId, entries, null, true);
          return usePdfExport({ walkthroughId, floors, activeFloorId: floorA, title: "Walk" });
        },
        { wrapper: ({ children }) => (
          <ViewerActiveStateProvider value={{ walkthroughId, isActive: true }}>{children}</ViewerActiveStateProvider>
        ) },
      );
      return result;
    };
    const widths = async (blob: Blob) =>
      (await PDFDocument.load(await blob.arrayBuffer())).getPages().map((page) => page.getWidth());

    it("goes out as one file, in the walk's own page order", async () => {
      const result = await setUp();
      for (const mode of ["download", "print"] as const) {
        await act(async () => void (await result.current.exportWalk(mode)));
        const [how, blob, name] = mocks.deliver.mock.calls.at(-1)!;
        expect([how, name]).toEqual([mode, "Walk-annotated.pdf"]);
        expect(await widths(blob)).toEqual([101, 201, 102, 900, 900]);
      }
      const [first, second] = mocks.exportPdf.mock.calls.map(([request]) => request);
      expect([first.walkNote, second.walkNote]).toEqual(["Bring a ladder", undefined]);
      expect([first.pageLayout.numbers, second.pageLayout.numbers]).toEqual([[1, 3], [2]]);
      expect(second.pageLayout.walkPages).toEqual({ [`${floorA}:0`]: 1, [`${floorB}:0`]: 2, [`${floorA}:1`]: 3 });
    });

    it("counts picked pages over the whole walk", async () => {
      const result = await setUp();
      let built: { blob: Blob; fileName: string } | null = null;
      await act(async () => { built = await result.current.exportWalk("save", { marks: "annotated", pages: [2, 3] }); });
      // No marks on this walk, and picked pages leave its note out: nothing is
      // annotated, so the name doesn't say so (SUITE-RULES, The Share menu).
      expect(built!.fileName).toBe("Walk-p2-3.pdf");
      expect(await widths(built!.blob)).toEqual([201, 102, 900, 900]);
      expect(mocks.deliver).not.toHaveBeenCalled();
    });

    it("says which plan could not be exported", async () => {
      const result = await setUp();
      mocks.exportPdf.mockRejectedValue(new Error("no"));
      await act(async () => void (await result.current.exportWalk("download")));
      expect(result.current.error).toBe("A: Could not export this PDF. Try again.");
      expect(mocks.deliver).not.toHaveBeenCalled();
    });
  });

  it("does not expose provider details on unexpected failure", async () => {
    mocks.snapshot.mockRejectedValue(new Error("Supabase provider secret"));
    render(view(true, floorA));
    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() => expect(screen.getByTestId("pdf-export-error").textContent).toContain("Could not export"));
    expect(screen.getByTestId("pdf-export-error").textContent).not.toContain("Supabase");
  });

  it("does not start the imported-edit query when the saved snapshot fails", async () => {
    mocks.snapshot.mockRejectedValue(new Error("saved snapshot failed"));
    render(view(true, floorA));

    fireEvent.click(screen.getByTestId("pdf-export-button"));

    await waitFor(() =>
      expect(screen.getByTestId("pdf-export-error").textContent).toContain(
        "Could not export",
      ),
    );
    expect(mocks.importedSnapshot).not.toHaveBeenCalled();
    expect(mocks.exportPdf).not.toHaveBeenCalled();
  });

  it("times out a never-settling confirmed snapshot and clears working state", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | null = null;
    mocks.snapshot.mockImplementation(({ signal: nextSignal }: { signal: AbortSignal }) => {
      signal = nextSignal;
      return new Promise(() => {});
    });
    render(view(true, floorA));
    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await act(async () => {});
    expect(screen.getByTestId("pdf-export-button").textContent).toContain("Exporting");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PDF_EXPORT_LIMITS.maxTotalMs);
    });

    expect((signal as AbortSignal | null)?.aborted).toBe(true);
    expect(screen.getByTestId("pdf-export-button").textContent).toContain("Export PDF");
    expect(screen.getByTestId("pdf-export-error").textContent).toContain("timed out");
    expect(mocks.exportPdf).not.toHaveBeenCalled();
  });
});
