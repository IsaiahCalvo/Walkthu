// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerShareMenu } from "./viewer-share-menu";
import { saveBlob } from "./export-download";

vi.mock("./pdf-print-item", () => ({ PdfPrintItem: () => <button type="button" role="menuitem"><svg aria-hidden="true" />Print…</button> }));
// Nothing waits on this device here (job-file-menu-item.waits.test.tsx).
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: async () => "" }));
vi.mock("./share-modal", () => ({ ShareModal: () => null }));
vi.mock("./export-download", async (load) => ({
  ...(await load<typeof import("./export-download")>()),
  saveBlob: vi.fn(),
}));

const fetchCsv = vi.fn();

beforeEach(() => vi.stubGlobal("fetch", fetchCsv));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const csvResponse = () => new Response("Name,Notes\r\n", {
  headers: {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": "attachment; filename*=UTF-8''Caf%C3%A9%20-%20nodes.csv",
  },
});

function open() {
  fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
  return screen.getByRole("menuitem", { name: "Export node list (.csv)" });
}

describe("Export node list (.csv) (#657)", () => {
  it("uses one request and one download for rapid clicks, even if the menu is closed and reopened", async () => {
    let finish!: (response: Response) => void;
    fetchCsv.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    render(<ViewerShareMenu walkthroughId="walk 1" title="Café" floors={[]} activeFloorId={null} />);
    const link = open();
    fireEvent.click(link);
    fireEvent.click(link);
    expect(link.getAttribute("aria-busy")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(open());

    await act(async () => {});
    expect(fetchCsv).toHaveBeenCalledExactlyOnceWith("/api/walkthroughs/walk%201/node-list", { cache: "no-store" });
    await act(async () => finish(csvResponse()));
    expect(saveBlob).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ size: 12 }), "Café - nodes.csv");
    expect(screen.queryByRole("menu", { name: "Share or export" })).toBeNull();
  });

  it("shows errors and allows a deliberate retry", async () => {
    fetchCsv.mockResolvedValueOnce(new Response(null, { status: 500 })).mockResolvedValueOnce(csvResponse());
    render(<ViewerShareMenu walkthroughId="walk" title="Plan" floors={[]} activeFloorId={null} />);
    const link = open();
    fireEvent.click(link);
    expect((await screen.findByRole("alert")).textContent).toContain("Try again");
    expect(saveBlob).not.toHaveBeenCalled();
    fireEvent.click(link);
    await waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(1));
  });
});
