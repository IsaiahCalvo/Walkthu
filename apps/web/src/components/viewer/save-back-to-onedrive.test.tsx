// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";

const exportActiveFloor = vi.fn();
const floorDriveStatusAction = vi.fn();
const openFloorSaveBackAction = vi.fn();
const floorSavedBackAction = vi.fn();
const floorDriveSettingsAction = vi.fn();
const unlinkFloorDriveAction = vi.fn();
const uploadInPieces = vi.fn();
const saveToOneDrive = vi.fn();

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/upload/microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));
vi.mock("./viewer-active-state", () => ({ useViewerActiveState: () => ({ isActive: true, walkthroughId: "w1" }) }));
vi.mock("./use-pdf-export", () => ({
  usePdfExport: () => ({ status: "idle", error: null, canExport: true, exportActiveFloor }),
}));
vi.mock("@/app/actions/floor-drive-actions", () => ({
  floorDriveStatusAction: (...args: unknown[]) => floorDriveStatusAction(...args),
  openFloorSaveBackAction: (...args: unknown[]) => openFloorSaveBackAction(...args),
  floorSavedBackAction: (...args: unknown[]) => floorSavedBackAction(...args),
  floorDriveSettingsAction: (...args: unknown[]) => floorDriveSettingsAction(...args),
  unlinkFloorDriveAction: (...args: unknown[]) => unlinkFloorDriveAction(...args),
}));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  uploadInPieces: (...args: unknown[]) => uploadInPieces(...args),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...args),
}));

import { SaveBackToOneDrive } from "./save-back-to-onedrive";
import { nextSaveBackAt, useFloorSaveBack } from "./use-floor-save-back";

const props = { walkthroughId: "w1", floors: [], activeFloorId: "f1", title: "Collier", enabled: true };
const link = { floorId: "f1", name: "Level 2 plan.pdf", webUrl: "https://od.example/plan", lastSavedAt: null, syncMinutes: 5, syncOff: false };
const built = () => ({ blob: new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }), fileName: "Level 2 plan (annotated).pdf" });

function Harness() {
  const saveBack = useFloorSaveBack(props);
  return (
    <>
      <span data-testid="attention">{saveBack.needsAttention ? "yes" : "no"}</span>
      <SaveBackToOneDrive saveBack={saveBack} />
    </>
  );
}

describe("SaveBackToOneDrive", () => {
  beforeEach(() => {
    window.localStorage.clear();
    floorDriveStatusAction.mockResolvedValue({ ready: true, links: [link] });
    exportActiveFloor.mockResolvedValue(built());
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("shows only on a floor that came from OneDrive", async () => {
    floorDriveStatusAction.mockResolvedValue({ ready: true, links: [{ ...link, floorId: "f2" }] });
    render(<Harness />);
    await vi.waitFor(() => expect(floorDriveStatusAction).toHaveBeenCalled());
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("writes the marked-up PDF back over the OneDrive file", async () => {
    openFloorSaveBackAction.mockResolvedValue({ ok: true, uploadUrl: "https://up.example/1" });
    uploadInPieces.mockResolvedValue({ eTag: "etag-2", cTag: "ctag-2", name: "Level 2 plan.pdf", parentReference: {} });
    floorSavedBackAction.mockResolvedValue({ ok: true, link: { ...link, lastSavedAt: new Date().toISOString() } });
    render(<Harness />);

    expect(await screen.findByText("Not saved back yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Save back to OneDrive" }));

    expect(await screen.findByText("Saved back to Level 2 plan.pdf.")).toBeTruthy();
    expect(screen.getByText("Saved back just now")).toBeTruthy();
    expect(openFloorSaveBackAction).toHaveBeenCalledWith("w1", "f1", { force: false });
    expect(uploadInPieces.mock.calls[0]![0]).toBe("https://up.example/1");
    expect(floorSavedBackAction).toHaveBeenCalledWith("w1", "f1", { eTag: "etag-2", cTag: "ctag-2", name: "Level 2 plan.pdf", webUrl: undefined });
  });

  it.each(["javascript:alert(1)", "http://od.example/plan"])(
    "shows the file and save status without links for %s",
    async (webUrl) => {
      const unsafeLink = { ...link, webUrl };
      floorDriveStatusAction.mockResolvedValue({ ready: true, links: [unsafeLink] });
      openFloorSaveBackAction.mockResolvedValue({ ok: true, uploadUrl: "https://up.example/1" });
      uploadInPieces.mockResolvedValue({ name: link.name });
      floorSavedBackAction.mockResolvedValue({ ok: true, link: { ...unsafeLink, lastSavedAt: new Date().toISOString() } });
      const { container } = render(<Harness />);

      expect(await screen.findByText(link.name)).toBeTruthy();
      expect(container.querySelector("a[href]")).toBeNull();
      fireEvent.click(screen.getByRole("menuitem", { name: "Save back to OneDrive" }));

      expect(await screen.findByText("Saved back to Level 2 plan.pdf.")).toBeTruthy();
      expect(container.querySelector("a[href]")).toBeNull();
    },
  );

  it("asks before saving over a file someone changed, and saves over it on request", async () => {
    openFloorSaveBackAction
      .mockResolvedValueOnce({ ok: false, code: "conflict", reason: "Someone changed Level 2 plan.pdf in OneDrive since Walkthru last saved it." })
      .mockResolvedValueOnce({ ok: true, uploadUrl: "https://up.example/2" });
    uploadInPieces.mockResolvedValue({ eTag: "etag-3" });
    floorSavedBackAction.mockResolvedValue({ ok: true, link });
    render(<Harness />);

    fireEvent.click(await screen.findByRole("menuitem", { name: "Save back to OneDrive" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save over it" }));

    expect(await screen.findByText("Saved back to Level 2 plan.pdf.")).toBeTruthy();
    expect(openFloorSaveBackAction).toHaveBeenLastCalledWith("w1", "f1", { force: true });
    expect(exportActiveFloor).toHaveBeenCalledTimes(1);
  });

  it("can save a copy instead, leaving the changed file alone and stopping the timer", async () => {
    openFloorSaveBackAction.mockResolvedValue({ ok: false, code: "conflict", reason: "Someone changed it." });
    saveToOneDrive.mockResolvedValue({ name: "Level 2 plan (annotated).pdf", webUrl: null });
    floorDriveSettingsAction.mockResolvedValue({ ok: true, link: { ...link, syncOff: true } });
    render(<Harness />);

    fireEvent.click(await screen.findByRole("menuitem", { name: "Save back to OneDrive" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save a copy" }));

    expect(
      await screen.findByText(/Saved a copy in OneDrive › Walkthru as Level 2 plan \(annotated\)\.pdf\. Level 2 plan\.pdf stays as it is, and Walkthru stops saving back to it on its own\./),
    ).toBeTruthy();
    expect(uploadInPieces).not.toHaveBeenCalled();
    expect(floorDriveSettingsAction).toHaveBeenCalledWith("w1", "f1", { syncOff: true });
  });

  it("offers only a copy when SharePoint locks the upload and links to the saved copy", async () => {
    openFloorSaveBackAction.mockResolvedValue({ ok: true, uploadUrl: "https://up.example/locked" });
    uploadInPieces.mockResolvedValue({ code: "locked", error: "The file is locked." });
    saveToOneDrive.mockResolvedValue({ name: "Copy.pdf", webUrl: "https://onedrive.live.com/copy" });
    floorDriveSettingsAction.mockResolvedValue({ ok: true, link: { ...link, syncOff: true } });
    render(<Harness />);

    fireEvent.click(await screen.findByRole("menuitem", { name: "Save back to OneDrive" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save a copy" }));

    expect(screen.queryByRole("button", { name: "Save over it" })).toBeNull();
    expect((await screen.findByRole("link", { name: "Open in OneDrive" })).getAttribute("href"))
      .toBe("https://onedrive.live.com/copy");
    expect(floorSavedBackAction).not.toHaveBeenCalled();
  });

  it("saves back on its own a few minutes after a change", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    openFloorSaveBackAction.mockResolvedValue({ ok: true, uploadUrl: "https://up.example/4" });
    uploadInPieces.mockResolvedValue({ eTag: "etag-4" });
    floorSavedBackAction.mockImplementation(async () => ({ ok: true, link: { ...link, lastSavedAt: new Date().toISOString() } }));
    render(<Harness />);
    await screen.findByText("Not saved back yet");
    // The words can show a moment before the hook starts to listen for edits.
    await act(async () => {});

    act(() => dispatchWalkthroughEvent("walkthrough.plan.edited", { walkthroughId: "w1" }));
    expect(await screen.findByText("Changes save back soon")).toBeTruthy();
    expect(window.localStorage.getItem("walkthru:save-back-dirty:f1")).not.toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * 60_000);
    });
    expect(exportActiveFloor).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    await vi.waitFor(() => expect(floorSavedBackAction).toHaveBeenCalled());
    expect(openFloorSaveBackAction).toHaveBeenCalledWith("w1", "f1", { force: false });
    expect(await screen.findByText("Saved back just now")).toBeTruthy();
    expect(window.localStorage.getItem("walkthru:save-back-dirty:f1")).toBeNull();
  });

  it("a timed save that meets a change in OneDrive waits and flags the menu", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    openFloorSaveBackAction.mockResolvedValue({ ok: false, code: "conflict", reason: "Someone changed it." });
    window.localStorage.setItem("walkthru:save-back-dirty:f1", String(Date.now() - 10 * 60_000));
    render(<Harness />);
    expect(await screen.findByText("Changes save back soon")).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000);
    });
    expect(await screen.findByRole("button", { name: "Save over it" })).toBeTruthy();
    expect(screen.getByTestId("attention").textContent).toBe("yes");
    expect(uploadInPieces).not.toHaveBeenCalled();
  });

  it("turning saving back off keeps the press", async () => {
    floorDriveSettingsAction.mockResolvedValue({ ok: true, link: { ...link, syncOff: true } });
    render(<Harness />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn off" }));
    expect(await screen.findByText("Saves only when you press it")).toBeTruthy();
    expect(floorDriveSettingsAction).toHaveBeenCalledWith("w1", "f1", { syncOff: true });
    expect(screen.getByRole("menuitem", { name: "Save back to OneDrive" })).toBeTruthy();
  });

  it("changes how often it saves back", async () => {
    floorDriveSettingsAction.mockResolvedValue({ ok: true, link: { ...link, syncMinutes: 15 } });
    render(<Harness />);
    fireEvent.click(await screen.findByRole("button", { name: "Save back on its own every" }));
    fireEvent.click(screen.getByRole("option", { name: "15 min" }));
    await vi.waitFor(() => expect(floorDriveSettingsAction).toHaveBeenCalledWith("w1", "f1", { syncMinutes: 15 }));
  });

  it("unlink drops the link", async () => {
    unlinkFloorDriveAction.mockResolvedValue({ ok: true });
    render(<Harness />);

    fireEvent.click(await screen.findByRole("button", { name: "Unlink" }));

    await vi.waitFor(() => expect(screen.queryByRole("menuitem")).toBeNull());
    expect(unlinkFloorDriveAction).toHaveBeenCalledWith("w1", "f1");
  });
});

describe("nextSaveBackAt", () => {
  it("waits the chosen minutes after the change, and after the last try", () => {
    const on = { syncMinutes: 5, syncOff: false };
    expect(nextSaveBackAt({ link: on, dirtySince: 0 })).toBeNull();
    expect(nextSaveBackAt({ link: { ...on, syncOff: true }, dirtySince: 1000 })).toBeNull();
    expect(nextSaveBackAt({ link: on, dirtySince: 1000 })).toBe(1000 + 5 * 60_000);
    expect(nextSaveBackAt({ link: on, dirtySince: 1000, lastTryAt: 400_000 })).toBe(400_000 + 5 * 60_000);
    expect(nextSaveBackAt({ link: on, dirtySince: 1000, retryAt: 9_999_999 })).toBe(9_999_999);
  });
});
