// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord, FloorRecord } from "@/lib/walkthroughs";
import { PdfExportButton } from "./pdf-export-button";

// Stub the download orchestration so the button test never touches pdf-lib or
// the DOM download path; those are covered by the lib unit tests.
const exportAndDownloadPdf = vi.fn();
vi.mock("@/lib/pdf-export/download-export", () => ({
  exportAndDownloadPdf: (...args: unknown[]) => exportAndDownloadPdf(...args),
}));

function pdfFloor(overrides: Partial<FloorRecord> = {}): FloorRecord {
  return {
    id: "floor-a",
    name: "Level 1",
    level_index: 0,
    active_asset_id: "asset-1",
    floor_assets: [
      {
        id: "asset-1",
        kind: "floorplan",
        format: "pdf",
        storage_path: "walkthroughs/x/plan.pdf",
        original_filename: "plan.pdf",
        width: null,
        height: null,
      },
    ],
    ...overrides,
  };
}

function imageFloor(): FloorRecord {
  return {
    id: "floor-img",
    name: "Photo",
    level_index: 0,
    active_asset_id: "asset-2",
    floor_assets: [
      {
        id: "asset-2",
        kind: "floorplan",
        format: "png",
        storage_path: "walkthroughs/x/pic.png",
        original_filename: "pic.png",
        width: null,
        height: null,
      },
    ],
  };
}

const strokeAnnotation: AnnotationRecord = {
  id: "s1",
  walkthrough_id: "w1",
  floor_id: "floor-a",
  pageIndex: 0,
  kind: "pen",
  updated_at: "2026-07-01T00:00:00.000Z",
  stroke: {
    points: [
      { xPct: 0, yPct: 0 },
      { xPct: 1, yPct: 1 },
    ],
    color: "#000000",
    opacity: 1,
    widthPx: 2,
  },
};

afterEach(() => {
  cleanup();
  exportAndDownloadPdf.mockReset();
});

describe("PdfExportButton", () => {
  it("renders a download button when the active floor is a PDF", () => {
    render(
      <PdfExportButton
        floors={[pdfFloor()]}
        activeFloorId="floor-a"
        annotationsByPage={{ "floor-a:0": [strokeAnnotation] }}
        title="My Plan"
      />,
    );
    expect(screen.getByTestId("pdf-export-button").textContent).toContain(
      "Download PDF",
    );
  });

  it("renders nothing when the active floor has no PDF asset", () => {
    render(
      <PdfExportButton
        floors={[imageFloor()]}
        activeFloorId="floor-img"
        annotationsByPage={{}}
        title="My Plan"
      />,
    );
    expect(screen.queryByTestId("pdf-export-button")).toBeNull();
  });

  it("bakes + downloads on click and passes the assembled annotations", async () => {
    exportAndDownloadPdf.mockResolvedValueOnce({
      blob: new Blob(),
      fileName: "x.pdf",
      written: 1,
      removed: 0,
    });
    render(
      <PdfExportButton
        floors={[pdfFloor()]}
        activeFloorId="floor-a"
        annotationsByPage={{ "floor-a:0": [strokeAnnotation] }}
        title="My Plan"
      />,
    );
    fireEvent.click(screen.getByTestId("pdf-export-button"));

    await waitFor(() => expect(exportAndDownloadPdf).toHaveBeenCalledTimes(1));
    const arg = exportAndDownloadPdf.mock.calls[0][0] as {
      sourceUrl: string;
      annotationsByPage: Record<number, unknown[]>;
    };
    expect(arg.sourceUrl).toContain("/api/floor-assets/asset-1/file");
    expect(arg.annotationsByPage[1]).toHaveLength(1);
  });

  it("surfaces a failure message when the export throws", async () => {
    exportAndDownloadPdf.mockRejectedValueOnce(new Error("boom"));
    render(
      <PdfExportButton
        floors={[pdfFloor()]}
        activeFloorId="floor-a"
        annotationsByPage={{ "floor-a:0": [strokeAnnotation] }}
        title="My Plan"
      />,
    );
    fireEvent.click(screen.getByTestId("pdf-export-button"));
    await waitFor(() =>
      expect(screen.getByTestId("pdf-export-error").textContent).toContain(
        "boom",
      ),
    );
  });
});
