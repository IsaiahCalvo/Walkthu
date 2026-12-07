// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const browseDrive = vi.fn();
const saveToOneDrive = vi.fn();
const connectMicrosoft = vi.fn();
let connected = true;
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("./microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  microsoftStatus: async () => ({ connected, email: "someone@example.com" }),
  browseDrive: (...args: unknown[]) => browseDrive(...args),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...args),
  connectMicrosoft: (...args: unknown[]) => connectMicrosoft(...args),
}));

import { OneDriveSaveDialog, readSavePlace, savedFileName } from "./onedrive-save-dialog";

const bytes = new Uint8Array([1, 2, 3]);
function open(onSaved = vi.fn(), onClose = vi.fn()) {
  render(<OneDriveSaveDialog heading="Save node list to OneDrive" defaultName="Collier nodes.csv" bytes={bytes} onSaved={onSaved} onClose={onClose} />);
  return { onSaved, onClose };
}

describe("OneDriveSaveDialog", () => {
  beforeEach(() => {
    window.localStorage.clear();
    connected = true;
    browseDrive.mockImplementation(async (_client: unknown, request: { folder?: string; folderLink?: string }) => {
      if (request.folderLink) return { folder: "site:b!x:01ABC", name: "Projects", folders: ["2026"], places: [], files: [] };
      if (request.folder === "") return { folders: ["Walkthru", "Jobs"], places: [{ name: "Team site", folder: "site:b!t:01T" }], files: [] };
      return { folders: [], places: [], files: [] };
    });
    saveToOneDrive.mockResolvedValue({ name: "Collier nodes.csv", webUrl: null });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("starts in OneDrive › Walkthru, can go up and into a shared place, and remembers it", async () => {
    const { onSaved, onClose } = open();
    expect(await screen.findByText("Save in Walkthru")).toBeTruthy();
    expect(screen.getByText("No folders here. The file goes in Walkthru.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("Save in OneDrive")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Team site" }));
    expect(await screen.findByText("Save in Team site")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save here" }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ name: "Collier nodes.csv", webUrl: null, place: "Team site" }));
    expect(saveToOneDrive).toHaveBeenCalledWith(expect.anything(), { name: "Collier nodes.csv", bytes, folder: "site:b!t:01T" });
    expect(onClose).toHaveBeenCalled();
    expect(readSavePlace()).toEqual({ folder: "site:b!t:01T", title: "Team site" });
  });

  it("filters SharePoint sites and opens the site's document library", async () => {
    browseDrive.mockImplementation(async (_client, request) => {
      if (request.folder === "") return {
        folders: ["Personal"], files: [],
        places: [{ name: "A shared folder", folder: "shared:folder", kind: "shared" }],
      };
      if (request.folder === "sharepoint:") return {
        folders: [], files: [],
        places: [
          { name: "Operations", folder: "sharepoint:/operations", kind: "sites" },
          { name: "Engineering", folder: "sharepoint:/engineering", kind: "sites" },
        ],
      };
      if (request.folder === "sharepoint:/engineering") return {
        folders: [], files: [], places: [{ name: "Project Documents", folder: "site:drive:library" }],
      };
      return { folders: [], files: [], places: [] };
    });
    render(<OneDriveSaveDialog heading="Save Excel" defaultName="Nodes.xlsx" bytes={new Uint8Array([1])}
      onSaved={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Back" }));
    fireEvent.click(await screen.findByRole("button", { name: "SharePoint Sites" }));
    expect(screen.queryByRole("button", { name: "A shared folder" })).toBeNull();
    fireEvent.change(await screen.findByLabelText("Filter folders and sites"), { target: { value: "engineering" } });
    expect(screen.queryByRole("button", { name: "Operations" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Engineering" }));
    fireEvent.click(await screen.findByRole("button", { name: "Project Documents" }));
    expect(await screen.findByText("Save in Project Documents")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Folder path" }).textContent).toContain("Engineering");
  });

  it("gives the close button and folder rows 44px touch targets", async () => {
    open();
    await screen.findByText("Save in Walkthru");
    const close = screen.getByRole("button", { name: "Close" });
    expect(close.classList).toContain("pointer-coarse:h-11");
    expect(close.classList).toContain("pointer-coarse:w-11");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    for (const name of ["Jobs", "Team site"]) {
      expect((await screen.findByRole("button", { name })).classList).toContain("pointer-coarse:min-h-11");
    }
  });

  it("opens a pasted SharePoint folder link, and turns away a file link", async () => {
    open();
    await screen.findByText("Save in Walkthru");
    fireEvent.change(screen.getByLabelText("SharePoint or Teams folder link"), { target: { value: "https://contoso.sharepoint.com/sites/x/Projects" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(await screen.findByText("Save in Projects")).toBeTruthy();
    expect(screen.getByRole("button", { name: "2026" })).toBeTruthy();

    browseDrive.mockResolvedValueOnce({ folders: [], places: [], files: [], file: { name: "Plan.pdf", driveId: "d", itemId: "i", size: 1 } });
    fireEvent.change(screen.getByLabelText("SharePoint or Teams folder link"), { target: { value: "https://contoso.sharepoint.com/x/Plan.pdf" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(await screen.findByText("That link is to a file. Paste a link to a folder.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to the folder" }));
    expect(await screen.findByText("Save in Projects")).toBeTruthy();
  });

  it("keeps the file's ending when the name is changed, and asks for a name", async () => {
    open();
    await screen.findByText("Save in Walkthru");
    fireEvent.change(screen.getByLabelText("File name"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save here" }));
    expect(await screen.findByText("Give the file a name.")).toBeTruthy();
    expect(saveToOneDrive).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("File name"), { target: { value: "Level 2 devices" } });
    fireEvent.click(screen.getByRole("button", { name: "Save here" }));
    await vi.waitFor(() => expect(saveToOneDrive).toHaveBeenCalledWith(expect.anything(), { name: "Level 2 devices.csv", bytes, folder: "Walkthru" }));
  });

  it("connects Microsoft first when there is no sign-in", async () => {
    connected = false;
    connectMicrosoft.mockResolvedValue({ ok: true });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Connect Microsoft" }));
    expect(await screen.findByText("Save in Walkthru")).toBeTruthy();
    expect(connectMicrosoft).toHaveBeenCalledTimes(1);
  });

  it("names", () => {
    expect(savedFileName("Plan", ".pdf")).toBe("Plan.pdf");
    expect(savedFileName("Plan.PDF", ".pdf")).toBe("Plan.PDF");
    expect(savedFileName("a/b", ".csv")).toBe("a-b.csv");
    expect(savedFileName(".pdf", ".pdf")).toBeNull();
    expect(savedFileName("", ".pdf")).toBeNull();
  });
});
