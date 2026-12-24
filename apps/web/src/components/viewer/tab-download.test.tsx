// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askForWalkExport, takeWalkExportAsk } from "@/lib/walk-export-request";
import { TabDownload } from "./tab-download";

const pdf = vi.hoisted(() => ({
  state: { canExport: true, status: "idle", error: null as string | null },
  exportActiveFloor: vi.fn(),
}));
const showToast = vi.hoisted(() => vi.fn());
vi.mock("./use-pdf-export", () => ({
  usePdfExport: () => ({ ...pdf.state, exportActiveFloor: pdf.exportActiveFloor }),
}));
vi.mock("@/vendor/survey-viewer/src/utils/toast", () => ({ showToast }));

const element = <TabDownload walkthroughId="a" title="Lobby" floors={[]} activeFloorId="f" />;

beforeEach(() => {
  pdf.state = { canExport: true, status: "idle", error: null };
  pdf.exportActiveFloor.mockReset().mockResolvedValue({ blob: new Blob(), fileName: "Lobby (annotated).pdf" });
  showToast.mockReset();
});
afterEach(() => {
  cleanup();
  takeWalkExportAsk("a");
  takeWalkExportAsk("b");
});

describe("Download on a document's tab", () => {
  it("saves the PDF at once and says so", async () => {
    render(element);
    expect(pdf.exportActiveFloor).not.toHaveBeenCalled();
    await act(async () => askForWalkExport("a"));
    expect(pdf.exportActiveFloor).toHaveBeenCalledExactlyOnceWith("download");
    expect(showToast).toHaveBeenCalledWith("Downloaded Lobby (annotated).pdf", "success");
  });

  it("waits until the document is in front, then runs once", async () => {
    pdf.state.canExport = false;
    const { rerender } = render(element);
    await act(async () => askForWalkExport("a"));
    expect(pdf.exportActiveFloor).not.toHaveBeenCalled();
    pdf.state = { ...pdf.state, canExport: true };
    await act(async () => rerender(<TabDownload walkthroughId="a" title="Lobby" floors={[]} activeFloorId="g" />));
    expect(pdf.exportActiveFloor).toHaveBeenCalledTimes(1);
  });

  it("leaves another document's ask alone", async () => {
    render(element);
    await act(async () => askForWalkExport("b"));
    expect(pdf.exportActiveFloor).not.toHaveBeenCalled();
  });

  it("shows why it failed", () => {
    pdf.state = { canExport: true, status: "error", error: "Could not export this PDF. Try again." };
    render(element);
    expect(showToast).toHaveBeenCalledWith("Could not export this PDF. Try again.", "error");
  });
});
