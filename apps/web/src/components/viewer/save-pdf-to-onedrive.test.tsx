// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const exportActiveFloor = vi.fn();
const saveToOneDrive = vi.fn();
const connectMicrosoft = vi.fn();
const browseDrive = vi.fn();
let flagOn = true;
let pdfState: { status: string; error: string | null } = { status: "idle", error: null };

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/upload/microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => flagOn }));
vi.mock("./use-pdf-export", () => ({
  usePdfExport: () => ({ ...pdfState, canExport: true, exportActiveFloor }),
}));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...args),
  connectMicrosoft: (...args: unknown[]) => connectMicrosoft(...args),
  microsoftStatus: async () => ({ connected: true, email: "someone@example.com" }),
  browseDrive: (...args: unknown[]) => browseDrive(...args),
}));

import { SavePdfToOneDrive } from "./save-pdf-to-onedrive";

const props = { walkthroughId: "w1", floors: [], activeFloorId: "f1", title: "Collier" };
const built = () => ({ blob: new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }), fileName: "Level 2 (annotated).pdf" });

describe("SavePdfToOneDrive", () => {
  // The dialog loads on first use. Load it here, so the first test's wait
  // for the dialog doesn't depend on how fast this machine imports it.
  beforeAll(async () => {
    await import("@/components/upload/onedrive-save-dialog");
  });

  afterEach(() => {
    cleanup();
    exportActiveFloor.mockReset();
    saveToOneDrive.mockReset();
    connectMicrosoft.mockReset();
    flagOn = true;
    pdfState = { status: "idle", error: null };
  });

  it("asks where to save the marked-up PDF, then links to it", async () => {
    window.localStorage.clear();
    exportActiveFloor.mockResolvedValue(built());
    browseDrive.mockImplementation(async (_client: unknown, request: { folder: string }) =>
      request.folder === "Walkthru" ? { folders: ["Collier"], places: [], files: [] } : { folders: [], places: [], files: [] },
    );
    saveToOneDrive.mockResolvedValue({ name: "Level 2 (annotated) 1.pdf", webUrl: "https://od.example/p" });
    render(<SavePdfToOneDrive {...props} />);

    fireEvent.click(screen.getByRole("menuitem", { name: "Save PDF to OneDrive / SharePoint" }));
    expect(await screen.findByRole("dialog", { name: "Save PDF to OneDrive / SharePoint" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Collier" }));
    expect(await screen.findByText("Save in Collier")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save here" }));

    const link = await screen.findByRole("link", { name: "Level 2 (annotated) 1.pdf" });
    expect(link.getAttribute("href")).toBe("https://od.example/p");
    expect(screen.getByText(/Saved in Collier as/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(exportActiveFloor).toHaveBeenCalledWith("build");
    const [, request] = saveToOneDrive.mock.calls[0] as [unknown, { name: string; bytes: Uint8Array; folder: string }];
    expect(request).toMatchObject({ name: "Level 2 (annotated).pdf", folder: "Walkthru/Collier" });
    expect(Array.from(request.bytes)).toEqual([37, 80, 68, 70]);
  });

  it("saves nothing when the PDF could not be made, and shows why", async () => {
    exportActiveFloor.mockResolvedValue(null);
    pdfState = { status: "error", error: "The source PDF is too large to export safely." };
    render(<SavePdfToOneDrive {...props} />);

    fireEvent.click(screen.getByRole("menuitem", { name: "Save PDF to OneDrive / SharePoint" }));

    expect((await screen.findByRole("alert")).textContent).toBe("The source PDF is too large to export safely.");
    expect(saveToOneDrive).not.toHaveBeenCalled();
  });

  it("allows retry after the browser fails to read the PDF", async () => {
    exportActiveFloor.mockResolvedValueOnce({
      ...built(), blob: { arrayBuffer: async () => { throw new DOMException("Read failed", "NotReadableError"); } },
    }).mockResolvedValueOnce(built());
    browseDrive.mockResolvedValue({ folders: [], places: [], files: [] });
    render(<SavePdfToOneDrive {...props} />);
    const save = screen.getByRole("menuitem");
    fireEvent.click(save);
    expect((await screen.findByRole("alert")).textContent).toMatch(/try saving it again/i);
    expect(save.getAttribute("aria-busy")).toBe("false");
    expect(saveToOneDrive).not.toHaveBeenCalled();
    fireEvent.click(save);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stays hidden without the OneDrive flag", () => {
    flagOn = false;
    render(<SavePdfToOneDrive {...props} />);
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});
