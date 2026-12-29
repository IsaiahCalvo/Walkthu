// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const browseDrive = vi.fn();
const saveToOneDrive = vi.fn();
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("./microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  microsoftStatus: async () => ({ connected: true, email: "someone@example.com" }),
  browseDrive: (...args: unknown[]) => browseDrive(...args),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...args),
}));

import { OneDriveSaveDialog, readSavePlace } from "./onedrive-save-dialog";

const PLACE_KEY = "walkthru:onedrive-save-place";
const bytes = new Uint8Array([1, 2, 3]);
const GONE = { error: "The OneDrive folder was moved or deleted.", code: "gone" };

function show() {
  return render(
    <OneDriveSaveDialog heading="Save PDF to OneDrive" defaultName="Plan.pdf" bytes={bytes} onSaved={vi.fn()} onClose={vi.fn()} />,
  );
}

// #566: the last folder saved to was deleted in OneDrive. The dialog must not
// keep sending you back to it.
describe("OneDriveSaveDialog when the kept folder is gone", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(PLACE_KEY, JSON.stringify({ folder: "Walkthru/Old job", title: "Old job" }));
    browseDrive.mockImplementation(async (_client: unknown, request: { folder?: string }) => {
      if (request.folder === "Walkthru/Old job") return GONE;
      if (request.folder === "") return { folders: ["Walkthru", "Jobs"], places: [], files: [] };
      return { folders: [], places: [], files: [] };
    });
    saveToOneDrive.mockResolvedValue({ name: "Plan.pdf", webUrl: null });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("offers OneDrive's top, and the next dialog starts in Walkthru", async () => {
    show();
    expect(await screen.findByText(GONE.error)).toBeTruthy();
    expect(readSavePlace()).toEqual({ folder: "Walkthru", title: "Walkthru" });
    fireEvent.click(screen.getByRole("button", { name: "Back to OneDrive" }));
    expect(await screen.findByText("Save in OneDrive")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Jobs" })).toBeTruthy();
    cleanup();

    show();
    expect(await screen.findByText("Save in Walkthru")).toBeTruthy();
  });

  it("goes back to the folder when only the SharePoint sites ask to connect again (KAL-1048)", async () => {
    window.localStorage.clear();
    browseDrive.mockImplementation(async (_client: unknown, request: { folder?: string }) =>
      request.folder === "sharepoint:"
        ? { error: "Connect Microsoft again to see SharePoint sites.", code: "reconnect" }
        : { folders: [], places: [{ name: "SharePoint Sites", folder: "sharepoint:" }], files: [] },
    );
    show();
    fireEvent.click(await screen.findByRole("button", { name: "SharePoint Sites" }));
    expect(await screen.findByRole("button", { name: "Connect Microsoft again" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to the folder" }));
    expect(await screen.findByText("Save in Walkthru")).toBeTruthy();
  });

  it("offers OneDrive's top when a save finds the folder gone", async () => {
    window.localStorage.clear();
    saveToOneDrive.mockResolvedValue(GONE);
    show();
    await screen.findByText("Save in Walkthru");
    fireEvent.click(screen.getByRole("button", { name: "Save here" }));
    fireEvent.click(await screen.findByRole("button", { name: "Back to OneDrive" }));
    expect(await screen.findByText("Save in OneDrive")).toBeTruthy();
  });
});
