// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerRailActions } from "./viewer-rail-actions";
import { requestWalkthroughPdfExport } from "@/lib/pdf-export-requests";
import { PdfExportButton } from "./pdf-export-button";
import { resolveActivePdfFloor } from "./use-pdf-export";
import { PDF_EXPORT_LIMITS } from "@/lib/pdf-export/limits";
import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";

vi.mock("./share-modal",()=>({ShareModal:()=>null}));

const mocks = vi.hoisted(() => ({
  snapshot: vi.fn(),
  importedSnapshot: vi.fn(),
  exportPdf: vi.fn(),
  client: {},
  transport: {
    supabaseUrl: "https://example.supabase.co",
    publishableKey: "publishable-key",
    accessToken: "access-token",
  },
  createTransport: vi.fn(),
}));

vi.mock("@/utils/supabase/client", () => ({ createClient: () => mocks.client }));
vi.mock("@/lib/pdf-export/annotation-snapshot", () => ({
  fetchConfirmedFloorAnnotationSnapshot: (...args: unknown[]) => mocks.snapshot(...args),
}));
vi.mock("@/lib/pdf-export/imported-edit-snapshot", () => ({
  fetchConfirmedImportedPdfAnnotationEditSnapshot: (...args: unknown[]) =>
    mocks.importedSnapshot(...args),
}));
vi.mock("@/lib/pdf-export/download-export", () => ({
  exportAndDownloadPdf: (...args: unknown[]) => mocks.exportPdf(...args),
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

function view(isActive: boolean, activeFloorId: string | null) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId, isActive }}>
      <PdfExportButton walkthroughId={walkthroughId} floors={[pdfFloor(floorA, "asset-a"), pdfFloor(floorB, "asset-b")]} activeFloorId={activeFloorId} title="Walk" />
    </ViewerActiveStateProvider>
  );
}

function cachedViews(active: "a" | "b") {
  const floors = [pdfFloor(floorA, "asset-a"), pdfFloor(floorB, "asset-b")];
  return (
    <>
      <ViewerActiveStateProvider
        value={{ walkthroughId, isActive: active === "a" }}
      >
        <PdfExportButton
          walkthroughId={walkthroughId}
          floors={floors}
          activeFloorId={floorA}
          title="Walk"
        />
      </ViewerActiveStateProvider>
      <ViewerActiveStateProvider
        value={{ walkthroughId, isActive: active === "b" }}
      >
        <PdfExportButton
          walkthroughId={walkthroughId}
          floors={floors}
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
  mocks.exportPdf.mockReset();
  mocks.createTransport.mockReset();
});

beforeEach(() => {
  mocks.importedSnapshot.mockResolvedValue([]);
  mocks.createTransport.mockResolvedValue(mocks.transport);
});

describe("PdfExportButton", () => {
  it("shows a tab download failure while its share menu remains closed", async()=>{
    mocks.snapshot.mockRejectedValue(new Error("Snapshot failed"));
    render(<ViewerActiveStateProvider value={{isActive:true,walkthroughId}}><ViewerRailActions walkthroughId={walkthroughId} title="Walk" floors={[pdfFloor(floorB,"asset-b")]} activeFloorId={floorB}/></ViewerActiveStateProvider>);
    act(()=>requestWalkthroughPdfExport(walkthroughId));
    await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("Could not export this PDF. Try again."));
    expect(screen.getByRole("button",{name:"Share or download"}).getAttribute("aria-expanded")).toBe("false");
  });

  it("rejects a download when known floors have no usable active assets", async () => {
    const floor = {...pdfFloor(floorA,"missing"),active_asset_id:null};
    render(<ViewerActiveStateProvider value={{isActive:true,walkthroughId}}><ViewerRailActions walkthroughId={walkthroughId} title="Walk" floors={[floor]} activeFloorId={null}/></ViewerActiveStateProvider>);
    act(()=>requestWalkthroughPdfExport(walkthroughId));
    await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("no active PDF"));
  });

  it("rejects a queued no-PDF request and shows feedback outside the closed rail menu", async () => {
    render(<ViewerActiveStateProvider value={{isActive:true,walkthroughId}}><ViewerRailActions walkthroughId={walkthroughId} title="Walk" floors={[]} activeFloorId={null}/></ViewerActiveStateProvider>);
    act(()=>requestWalkthroughPdfExport(walkthroughId));
    await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("no active PDF"));
    expect(mocks.exportPdf).not.toHaveBeenCalled();
  });

  it("handles a tab download while the rail menu stays closed", async () => {
    mocks.snapshot.mockResolvedValue([]);mocks.importedSnapshot.mockResolvedValue([]);
    mocks.exportPdf.mockResolvedValue({blob:new Blob(),fileName:"b.pdf",written:0,removed:0,updated:0});
    render(<ViewerActiveStateProvider value={{isActive:true,walkthroughId}}><ViewerRailActions walkthroughId={walkthroughId} title="Walk" floors={[pdfFloor(floorB,"asset-b")]} activeFloorId={floorB}/></ViewerActiveStateProvider>);
    act(()=>requestWalkthroughPdfExport(walkthroughId));
    await waitFor(()=>expect(mocks.exportPdf).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button",{name:"Share or download"}).getAttribute("aria-expanded")).toBe("false");
  });
  it("keeps a cold-tab download until its viewer mounts", async () => {
    mocks.snapshot.mockResolvedValue([]);mocks.importedSnapshot.mockResolvedValue([]);
    mocks.exportPdf.mockResolvedValue({blob:new Blob(),fileName:"b.pdf",written:0,removed:0,updated:0});
    act(()=>requestWalkthroughPdfExport(walkthroughId));
    render(view(true,floorB));
    await waitFor(()=>expect(mocks.exportPdf).toHaveBeenCalledTimes(1));
  });

  it("downloads only the document named by a tab-menu request", async () => {
    mocks.snapshot.mockResolvedValue([]);
    mocks.importedSnapshot.mockResolvedValue([]);
    mocks.exportPdf.mockResolvedValue({blob:new Blob(),fileName:"b.pdf",written:0,removed:0,updated:0});
    render(view(true, floorB));
    act(() => window.dispatchEvent(new CustomEvent("walkthrough.export.requested", {detail:{walkthroughId:"other"}})));
    expect(mocks.exportPdf).not.toHaveBeenCalled();
    act(() => window.dispatchEvent(new CustomEvent("walkthrough.export.requested", {detail:{walkthroughId}})));
    await waitFor(() => expect(mocks.exportPdf).toHaveBeenCalledTimes(1));
  });

  it("uses the active asset id as canonical source identity when source_asset_id is null", () => {
    expect(
      resolveActivePdfFloor(
        [pdfFloor(floorA, "asset-a", null)],
        floorA,
        "Walk",
      ),
    ).toMatchObject({ assetId: "asset-a", sourceAssetId: "asset-a" });
  });

  it("renders only for the exact active viewer and exact PDF floor", () => {
    const { rerender } = render(view(false, floorA));
    expect(screen.queryByTestId("pdf-export-button")).toBeNull();
    rerender(view(true, null));
    expect(screen.queryByTestId("pdf-export-button")).toBeNull();
    rerender(view(true, floorB));
    expect(screen.getByTestId("pdf-export-button")).toBeTruthy();
  });

  it("loads confirmed state and exports only the exact active floor", async () => {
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
      "Download PDF",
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
    expect(screen.getByTestId("pdf-export-button").textContent).toContain("Download PDF");
    expect(screen.getByTestId("pdf-export-error").textContent).toContain("timed out");
    expect(mocks.exportPdf).not.toHaveBeenCalled();
  });
});
