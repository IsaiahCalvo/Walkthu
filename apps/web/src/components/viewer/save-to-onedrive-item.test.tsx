// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const exportWalk = vi.fn();
const showToast = vi.fn();
const saveToOneDrive = vi.fn();
const connectMicrosoft = vi.fn();
const browseDrive = vi.fn();
let flagOn = true;
let failure: string | null = null;

vi.mock("@/vendor/survey-viewer/src/utils/toast", () => ({ showToast: (...args: unknown[]) => showToast(...args) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/upload/microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/use-cloud-files", () => ({ useCloudFilesOn: () => flagOn }));
// Nothing waits on this device here (job-file-menu-item.waits.test.tsx).
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: async () => "" }));
vi.mock("./use-pdf-export", () => ({
  usePdfExport: () => ({ canExport: true, exportWalk, lastFailure: () => failure }),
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
const built = () => ({ blob: new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }), fileName: "Collier-annotated.pdf" });

describe("SaveToOneDriveItem", () => {
  // The dialog loads on first use. Load it here, so the first test's wait
  // for the dialog doesn't depend on how fast this machine imports it.
  beforeAll(async () => {
    await import("@/components/upload/onedrive-save-dialog");
  });

  afterEach(() => {
    cleanup();
    exportWalk.mockReset();
    showToast.mockReset();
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
    exportWalk.mockResolvedValue(built());
    browseDrive.mockImplementation(async (_client: unknown, request: { folder: string }) =>
      request.folder === "Walkthru" ? { folders: ["Collier"], places: [], files: [] } : { folders: [], places: [], files: [] },
    );
    saveToOneDrive.mockResolvedValue({ name: "Collier-annotated 1.pdf", webUrl: "https://od.example/p" });
    const onDone = vi.fn();
    render(<SaveToOneDriveItem {...props} onDone={onDone} />);

    await openWindow();
    expect((screen.getByLabelText("File name") as HTMLInputElement).value).toBe("Collier-annotated.pdf");
    fireEvent.click(await screen.findByRole("button", { name: "Collier" }));
    expect(await screen.findByText("Save in Collier")).toBeTruthy();
    expect(exportWalk).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save here" }));

    await waitFor(() => expect(showToast).toHaveBeenCalledWith(
      "Saved Collier-annotated 1.pdf to OneDrive, in the Collier folder.", "success",
      { action: { label: "Open in OneDrive", onClick: expect.any(Function) } },
    ));
    expect(onDone).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(exportWalk.mock.calls[0]![0]).toBe("save");
    const [, request] = saveToOneDrive.mock.calls[0] as [unknown, { name: string; bytes: Uint8Array; folder: string }];
    expect(request).toMatchObject({ name: "Collier-annotated.pdf", folder: "Walkthru/Collier" });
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
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("Saved Collier - nodes.xlsx to OneDrive, in the Walkthru folder.", "success", {}));
    expect(exportWalk).not.toHaveBeenCalled();
    expect(saveToOneDrive.mock.calls[0]![1]).toMatchObject({ name: "Collier - nodes.xlsx" });
  });

  it("saves nothing when the PDF could not be made, shows why, and can try again", async () => {
    window.localStorage.clear();
    exportWalk.mockResolvedValueOnce(null).mockResolvedValueOnce(built());
    failure = "The source PDF is too large to export safely.";
    browseDrive.mockResolvedValue({ folders: [], places: [], files: [] });
    saveToOneDrive.mockResolvedValue({ name: "Collier-annotated.pdf", webUrl: null });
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
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("Saved Collier-annotated.pdf to OneDrive, in the Walkthru folder.", "success", {}));
  });

  it("stays hidden without the OneDrive flag", () => {
    flagOn = false;
    render(<SaveToOneDriveItem {...props} />);
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});
