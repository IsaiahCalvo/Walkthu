// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const exportActiveFloor = vi.fn();
const floorDriveStatusAction = vi.fn();
const openFloorSaveBackAction = vi.fn();
const floorSavedBackAction = vi.fn();
const unlinkFloorDriveAction = vi.fn();
const uploadInPieces = vi.fn();
const saveToOneDrive = vi.fn();

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/upload/microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));
vi.mock("./use-pdf-export", () => ({
  usePdfExport: () => ({ status: "idle", error: null, canExport: true, exportActiveFloor }),
}));
vi.mock("@/app/actions/floor-drive-actions", () => ({
  floorDriveStatusAction: (...args: unknown[]) => floorDriveStatusAction(...args),
  openFloorSaveBackAction: (...args: unknown[]) => openFloorSaveBackAction(...args),
  floorSavedBackAction: (...args: unknown[]) => floorSavedBackAction(...args),
  unlinkFloorDriveAction: (...args: unknown[]) => unlinkFloorDriveAction(...args),
}));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  uploadInPieces: (...args: unknown[]) => uploadInPieces(...args),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...args),
}));

import { SaveBackToOneDrive } from "./save-back-to-onedrive";

const props = { walkthroughId: "w1", floors: [], activeFloorId: "f1", title: "Collier" };
const link = { floorId: "f1", name: "Level 2 plan.pdf", webUrl: "https://od.example/plan", lastSavedAt: null };
const built = () => ({ blob: new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }), fileName: "Level 2 plan (annotated).pdf" });

describe("SaveBackToOneDrive", () => {
  beforeEach(() => {
    floorDriveStatusAction.mockResolvedValue({ ready: true, links: [link] });
    exportActiveFloor.mockResolvedValue(built());
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows only on a floor that came from OneDrive", async () => {
    floorDriveStatusAction.mockResolvedValue({ ready: true, links: [{ ...link, floorId: "f2" }] });
    render(<SaveBackToOneDrive {...props} />);
    await vi.waitFor(() => expect(floorDriveStatusAction).toHaveBeenCalled());
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("writes the marked-up PDF back over the OneDrive file", async () => {
    openFloorSaveBackAction.mockResolvedValue({ ok: true, uploadUrl: "https://up.example/1" });
    uploadInPieces.mockResolvedValue({ eTag: "etag-2", cTag: "ctag-2", name: "Level 2 plan.pdf", parentReference: {} });
    floorSavedBackAction.mockResolvedValue({ ok: true, link: { ...link, lastSavedAt: new Date().toISOString() } });
    render(<SaveBackToOneDrive {...props} />);

    expect(await screen.findByText("Not saved back yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Save back to OneDrive" }));

    expect(await screen.findByText("Saved back to Level 2 plan.pdf.")).toBeTruthy();
    expect(screen.getByText("Saved back just now")).toBeTruthy();
    expect(openFloorSaveBackAction).toHaveBeenCalledWith("w1", "f1", { force: false });
    expect(uploadInPieces.mock.calls[0]![0]).toBe("https://up.example/1");
    expect(floorSavedBackAction).toHaveBeenCalledWith("w1", "f1", { eTag: "etag-2", cTag: "ctag-2", name: "Level 2 plan.pdf", webUrl: undefined });
  });

  it("asks before saving over a file someone changed, and saves over it on request", async () => {
    openFloorSaveBackAction
      .mockResolvedValueOnce({ ok: false, code: "conflict", reason: "Someone changed Level 2 plan.pdf in OneDrive since Walkthru last saved it." })
      .mockResolvedValueOnce({ ok: true, uploadUrl: "https://up.example/2" });
    uploadInPieces.mockResolvedValue({ eTag: "etag-3" });
    floorSavedBackAction.mockResolvedValue({ ok: true, link });
    render(<SaveBackToOneDrive {...props} />);

    fireEvent.click(await screen.findByRole("menuitem", { name: "Save back to OneDrive" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save over it" }));

    expect(await screen.findByText("Saved back to Level 2 plan.pdf.")).toBeTruthy();
    expect(openFloorSaveBackAction).toHaveBeenLastCalledWith("w1", "f1", { force: true });
    expect(exportActiveFloor).toHaveBeenCalledTimes(1);
  });

  it("can save a copy instead, leaving the changed file alone", async () => {
    openFloorSaveBackAction.mockResolvedValue({ ok: false, code: "conflict", reason: "Someone changed it." });
    saveToOneDrive.mockResolvedValue({ name: "Level 2 plan (annotated).pdf", webUrl: null });
    render(<SaveBackToOneDrive {...props} />);

    fireEvent.click(await screen.findByRole("menuitem", { name: "Save back to OneDrive" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save a copy" }));

    expect(await screen.findByText(/Saved a copy in OneDrive › Walkthru as Level 2 plan \(annotated\)\.pdf\. Level 2 plan\.pdf stays as it is\./)).toBeTruthy();
    expect(uploadInPieces).not.toHaveBeenCalled();
  });

  it("stop saving back drops the link", async () => {
    unlinkFloorDriveAction.mockResolvedValue({ ok: true });
    render(<SaveBackToOneDrive {...props} />);

    fireEvent.click(await screen.findByRole("button", { name: "Stop saving back" }));

    await vi.waitFor(() => expect(screen.queryByRole("menuitem")).toBeNull());
    expect(unlinkFloorDriveAction).toHaveBeenCalledWith("w1", "f1");
  });
});
