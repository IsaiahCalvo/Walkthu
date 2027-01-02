// @vitest-environment jsdom
// KAL-1088: Settings > Sync, from Walkthru's own outboxes, OneDrive links and offline copies.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KeptCopy } from "@/lib/desktop/desktop-app";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { SyncSection } from "./settings-sync-section";

const mocks = vi.hoisted(() => ({
  waiting: vi.fn(), sendNow: vi.fn(), links: vi.fn(), change: vi.fn(), copies: vi.fn(), remove: vi.fn(), online: true, kept: new Map(),
}));
vi.mock("@/lib/waiting-here", () => ({ countWaitingWalks: mocks.waiting, sendWaitingNow: mocks.sendNow }));
vi.mock("@/app/actions/floor-drive-actions", () => ({ myFloorDriveLinksAction: mocks.links, floorDriveSettingsAction: mocks.change }));
vi.mock("@/lib/desktop/offline-copies", () => ({
  listOfflineCopies: mocks.copies, removeOfflineCopy: mocks.remove, useOfflineCopies: () => mocks.kept,
}));
vi.mock("@/lib/desktop/desktop-app", () => ({ canKeepOffline: () => true, isDesktopApp: () => false }));
vi.mock("@/lib/server-watch", () => ({ serverReached: () => mocks.online, subscribeServerReached: () => () => {} }));
vi.mock("@/lib/use-cloud-files", () => ({ useCloudFilesOn: () => true }));

const link = {
  floorId: "f1", walkthroughId: "w1", walkName: "Lobby walk", name: "Level 1.pdf", webUrl: null, lastSavedAt: null, syncMinutes: 5, syncOff: false,
};
const copy = (id: string, more: Partial<KeptCopy> = {}): KeptCopy => ({ id, name: `Walk ${id}`, bytes: 2_000_000, waiting: false, ...more });
beforeEach(() => {
  mocks.online = true;
  mocks.waiting.mockResolvedValue(0);
  mocks.links.mockResolvedValue({ ok: true, links: [] });
  mocks.copies.mockResolvedValue([]);
  mocks.remove.mockResolvedValue("removed");
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const state = () => document.querySelector("[data-sync-state]")?.getAttribute("data-sync-state");

describe("Your work", () => {
  it("is up to date with nothing waiting, and offers nothing to press", async () => {
    render(<SyncSection />);
    await waitFor(() => expect(state()).toBe("ok"));
    expect(screen.getByText("Up to date")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sync now" })).toBeNull();
  });

  it("counts the documents that wait, and sends them on a press", async () => {
    mocks.waiting.mockResolvedValue(2);
    render(<SyncSection />);
    await waitFor(() => expect(state()).toBe("waiting"));
    expect(screen.getByText("Changes to 2 documents are only on this device.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    expect(mocks.sendNow).toHaveBeenCalledOnce();
    expect(state()).toBe("saving");
  });

  it("says the work is safe here with no connection", async () => {
    mocks.online = false;
    mocks.waiting.mockResolvedValue(1);
    render(<SyncSection />);
    await waitFor(() => expect(state()).toBe("offline"));
    expect(screen.getByText("Changes to 1 document are kept on this device. They go online when you are back.")).toBeTruthy();
  });
});

describe("Save back to OneDrive", () => {
  const pick = async (words: string) => {
    fireEvent.click(await screen.findByRole("button", { name: /Save Level 1.pdf back to OneDrive/ }));
    await act(async () => fireEvent.click(screen.getByRole("option", { name: words })));
  };

  it("changes how often, and tells the walk that may be open behind it", async () => {
    mocks.links.mockResolvedValue({ ok: true, links: [link] });
    mocks.change.mockResolvedValue({ ok: true, link: { ...link, syncMinutes: 15 } });
    const told = vi.fn();
    const stop = addWalkthroughEventListener("walkthrough.drive-link.changed", ({ detail }) => told(detail.walkthroughId, detail.link.syncMinutes));
    render(<SyncSection />);
    expect(await screen.findByText("Lobby walk. Saves to OneDrive after your next change.")).toBeTruthy();
    await pick("Every 15 min");
    expect(mocks.change).toHaveBeenCalledWith("w1", "f1", { syncOff: false, syncMinutes: 15 });
    expect(told).toHaveBeenCalledWith("w1", 15);
    stop();
  });

  it("puts the choice back and says why when the server says no", async () => {
    mocks.links.mockResolvedValue({ ok: true, links: [link] });
    mocks.change.mockResolvedValue({ ok: false, reason: "Could not change saving back. Try again." });
    render(<SyncSection />);
    await pick("Off");
    expect(mocks.change).toHaveBeenCalledWith("w1", "f1", { syncOff: true });
    expect((await screen.findByRole("alert")).textContent).toContain("Could not change that file.");
    expect(document.querySelector("[data-save-back]")!.getAttribute("data-save-back")).toBe("5");
  });

  it("never calls a list that did not load empty", async () => {
    mocks.links.mockResolvedValue({ ok: false, reason: "The server could not read them." });
    render(<SyncSection />);
    expect((await screen.findByRole("alert")).textContent).toContain("We could not load your linked files.");
    expect(screen.queryByText(/No files yet/)).toBeNull();
    mocks.links.mockResolvedValue({ ok: true, links: [] });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/No files yet/)).toBeTruthy();
  });
});

describe("Kept on this device", () => {
  const kept = () => screen.getByRole("region", { name: "Kept on this device" });

  it("removes a copy, and holds on to one with work the server doesn't have", async () => {
    mocks.copies.mockResolvedValue([copy("a"), copy("b", { waiting: true })]);
    render(<SyncSection />);
    expect(await within(kept()).findByText("Has changes that are not online yet.")).toBeTruthy();
    expect(within(kept()).queryByRole("button", { name: "Remove Walk b from this device" })).toBeNull();
    mocks.copies.mockResolvedValue([copy("b", { waiting: true })]);
    await act(async () => fireEvent.click(within(kept()).getByRole("button", { name: "Remove Walk a from this device" })));
    expect(mocks.remove.mock.calls).toEqual([["a"]]);
    expect(within(kept()).queryByText("Walk a")).toBeNull();
  });

  it("Remove all leaves what still waits", async () => {
    mocks.copies.mockResolvedValue([copy("a"), copy("b"), copy("c", { waiting: true })]);
    render(<SyncSection />);
    const all = await within(kept()).findByRole("button", { name: "Remove all" });
    await act(async () => fireEvent.click(all));
    expect(mocks.remove.mock.calls).toEqual([["a"], ["b"]]);
  });

  it("says how to keep one when there is none, and when it can't be read", async () => {
    render(<SyncSection />);
    expect(await within(kept()).findByText(/Choose Make available offline/)).toBeTruthy();
    cleanup();
    mocks.copies.mockRejectedValue(new Error("no"));
    render(<SyncSection />);
    expect(await within(kept()).findByRole("alert")).toBeTruthy();
  });
});
