// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { PdfExportButton } from "./pdf-export-button";
import { PDF_EXPORT_LIMITS } from "@/lib/pdf-export/limits";
import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";

const mocks = vi.hoisted(() => ({
  snapshot: vi.fn(),
  exportPdf: vi.fn(),
  client: {},
}));

vi.mock("@/utils/supabase/client", () => ({ createClient: () => mocks.client }));
vi.mock("@/lib/pdf-export/annotation-snapshot", () => ({
  fetchConfirmedFloorAnnotationSnapshot: (...args: unknown[]) => mocks.snapshot(...args),
}));
vi.mock("@/lib/pdf-export/download-export", () => ({
  exportAndDownloadPdf: (...args: unknown[]) => mocks.exportPdf(...args),
}));

const walkthroughId = "00000000-0000-4000-8000-000000000010";
const floorA = "00000000-0000-4000-8000-000000000020";
const floorB = "00000000-0000-4000-8000-000000000021";
const points = [{ xPct: 0, yPct: 0 }, { xPct: 1, yPct: 1 }];

function pdfFloor(id: string, assetId: string): FloorRecord {
  return {
    id,
    name: id === floorA ? "A" : "B",
    level_index: 0,
    active_asset_id: assetId,
    floor_assets: [{ id: assetId, kind: "floorplan", format: "pdf", storage_path: `${id}.pdf`, original_filename: `${id}.pdf`, width: null, height: null }],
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

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.snapshot.mockReset();
  mocks.exportPdf.mockReset();
});

describe("PdfExportButton", () => {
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
    mocks.exportPdf.mockResolvedValue({ blob: new Blob(), fileName: "b.pdf", written: 1, removed: 0 });
    render(view(true, floorB));
    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() => expect(mocks.exportPdf).toHaveBeenCalledTimes(1));
    expect(mocks.snapshot).toHaveBeenCalledWith(expect.objectContaining({ walkthroughId, floorId: floorB, client: mocks.client }));
    expect(mocks.exportPdf).toHaveBeenCalledWith(expect.objectContaining({
      sourceUrl: floorAssetFileProxyUrl({ id: "asset-b", storage_path: `${floorB}.pdf` }),
      annotationsByPage: { 1: [expect.objectContaining({ id: confirmedRecord(floorB).id })] },
    }));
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

  it("does not expose provider details on unexpected failure", async () => {
    mocks.snapshot.mockRejectedValue(new Error("Supabase provider secret"));
    render(view(true, floorA));
    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() => expect(screen.getByTestId("pdf-export-error").textContent).toContain("Could not export"));
    expect(screen.getByTestId("pdf-export-error").textContent).not.toContain("Supabase");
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
