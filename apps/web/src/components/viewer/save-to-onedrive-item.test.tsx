// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const exportActiveFloor = vi.fn();
const saveToOneDrive = vi.fn();
const connectMicrosoft = vi.fn();
const browseDrive = vi.fn();
let flagOn = true;
let failure: string | null = null;

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/upload/microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/use-cloud-files", () => ({ useCloudFilesOn: () => flagOn }));
// Nothing waits on this device here (job-file-menu-item.waits.test.tsx).
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: async () => "" }));
vi.mock("./use-pdf-export", () => ({
  usePdfExport: () => ({ canExport: true, exportActiveFloor, lastFailure: () => failure }),
  resolveActivePdfFloor: () => ({ fileName: "Level 2" }),
}));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...args),
  connectMicrosoft: (...args: unknown[]) => connectMicrosoft(...args),
  microsoftStatus: async () => ({ connected: true, email: "someone@example.com" }),
  browseDrive: (...args: unknown[]) => browseDrive(...args),
}));

import { XLSX_CONTENT_TYPE } from "@/lib/xlsx-content-type";
import { SaveToOneDriveItem } from "./save-to-onedrive-item";

const props = { walkthroughId: "w1", floors: [], activeFloorId: "f1", title: "Collier" };
const built = () => ({ blob: new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }), fileName: "Level 2-annotated.pdf" });

describe("SaveToOneDriveItem", () => {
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
    failure = null;
    vi.unstubAllGlobals();
  });

  const openWindow = async () => {
    fireEvent.click(screen.getByRole("menuitem", { name: "Save to OneDrive…" }));
    return screen.findByRole("dialog", { name: "Save to OneDrive" });
  };

  it("asks where to save the marked-up PDF, then makes it and links to it", async () => {
    window.localStorage.clear();
    exportActiveFloor.mockResolvedValue(built());
    browseDrive.mockImplementation(async (_client: unknown, request: { folder: string }) =>
      request.folder === "Walkthru" ? { folders: ["Collier"], places: [], files: [] } : { folders: [], places: [], files: [] },
    );
    saveToOneDrive.mockResolvedValue({ name: "Level 2-annotated 1.pdf", webUrl: "https://od.example/p" });
    render(<SaveToOneDriveItem {...props} />);

    await openWindow();
    expect((screen.getByLabelText("File name") as HTMLInputElement).value).toBe("Level 2-annotated.pdf");
    fireEvent.click(await screen.findByRole("button", { name: "Collier" }));
    expect(await screen.findByText("Save in Collier")).toBeTruthy();
    expect(exportActiveFloor).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save here" }));

    const link = await screen.findByRole("link", { name: "Level 2-annotated 1.pdf" });
    expect(link.getAttribute("href")).toBe("https://od.example/p");
    expect(screen.getByText(/Saved in Collier as/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(exportActiveFloor.mock.calls[0]![0]).toBe("save");
    const [, request] = saveToOneDrive.mock.calls[0] as [unknown, { name: string; bytes: Uint8Array; folder: string }];
    expect(request).toMatchObject({ name: "Level 2-annotated.pdf", folder: "Walkthru/Collier" });
    expect(Array.from(request.bytes)).toEqual([37, 80, 68, 70]);
  });

  it("saves the Excel node list from the same window", async () => {
    window.localStorage.clear();
    browseDrive.mockResolvedValue({ folders: [], places: [], files: [] });
    saveToOneDrive.mockResolvedValue({ name: "Collier - nodes.xlsx", webUrl: null });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("xlsx", { headers: { "Content-Type": XLSX_CONTENT_TYPE } })));
    render(<SaveToOneDriveItem {...props} />);

    await openWindow();
    fireEvent.click(screen.getByRole("button", { name: "Format" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["PDF", "PowerPoint (.pptx)", "Excel (.xlsx)"]);
    fireEvent.click(screen.getByRole("option", { name: "Excel (.xlsx)" }));
    expect((screen.getByLabelText("File name") as HTMLInputElement).value).toBe("Collier - nodes.xlsx");
    fireEvent.click(await screen.findByRole("button", { name: "Save here" }));
    expect(await screen.findByText("Collier - nodes.xlsx")).toBeTruthy();
    expect(exportActiveFloor).not.toHaveBeenCalled();
    expect(saveToOneDrive.mock.calls[0]![1]).toMatchObject({ name: "Collier - nodes.xlsx" });
  });

  it("saves nothing when the PDF could not be made, shows why, and can try again", async () => {
    window.localStorage.clear();
    exportActiveFloor.mockResolvedValueOnce(null).mockResolvedValueOnce(built());
    failure = "The source PDF is too large to export safely.";
    browseDrive.mockResolvedValue({ folders: [], places: [], files: [] });
    saveToOneDrive.mockResolvedValue({ name: "Level 2-annotated.pdf", webUrl: null });
    render(<SaveToOneDriveItem {...props} />);

    await openWindow();
    const save = screen.getByRole("button", { name: "Save here" }) as HTMLButtonElement;
    await waitFor(() => expect(save.disabled).toBe(false));
    fireEvent.click(save);
    expect((await screen.findByRole("alert")).textContent).toBe(failure);
    expect(saveToOneDrive).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back to the folder" }));
    await waitFor(() => expect(save.disabled).toBe(false));
    fireEvent.click(save);
    expect(await screen.findByText("Level 2-annotated.pdf")).toBeTruthy();
  });

  it("stays hidden without the OneDrive flag", () => {
    flagOn = false;
    render(<SaveToOneDriveItem {...props} />);
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});
