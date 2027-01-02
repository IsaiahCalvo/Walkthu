// @vitest-environment jsdom
// KAL-1088: Settings > Sync, from Walkthru's own outboxes and offline copies.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KeptCopy } from "@/lib/desktop/desktop-app";
import { KEPT_HERE } from "@/vendor/survey-home/settingsSync.js";
import { openSettings, settingRow } from "@/test/open-settings";

const mocks = vi.hoisted(() => ({
  waiting: vi.fn(), sendNow: vi.fn(), copies: vi.fn(), remove: vi.fn(), online: true, kept: new Map(),
}));
vi.mock("@/lib/waiting-here", () => ({ countWaitingWalks: mocks.waiting, sendWaitingNow: mocks.sendNow }));
vi.mock("@/lib/desktop/offline-copies", () => ({
  listOfflineCopies: mocks.copies, removeOfflineCopy: mocks.remove, useOfflineCopies: () => mocks.kept,
}));
vi.mock("@/lib/desktop/desktop-app", () => ({ canKeepOffline: () => true, isDesktopApp: () => false }));
vi.mock("@/lib/server-watch", () => ({ serverReached: () => mocks.online, subscribeServerReached: () => () => {} }));

const copy = (id: string, more: Partial<KeptCopy> = {}): KeptCopy => ({ id, name: `Walk ${id}`, bytes: 2_000_000, waiting: false, ...more });
beforeEach(() => {
  mocks.online = true;
  mocks.waiting.mockResolvedValue(0);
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
    openSettings("sync");
    await waitFor(() => expect(state()).toBe("ok"));
    expect(settingRow("sync-now").textContent).toContain("Up to date");
    expect(screen.queryByRole("button", { name: "Sync now" })).toBeNull();
  });

  it("counts the documents that wait, and sends them on a press", async () => {
    mocks.waiting.mockResolvedValue(2);
    openSettings("sync");
    await waitFor(() => expect(state()).toBe("waiting"));
    expect(screen.getByText("Changes to 2 documents are only on this device.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    expect(mocks.sendNow).toHaveBeenCalledOnce();
    expect(state()).toBe("saving");
  });

  it("says the work is safe here with no connection", async () => {
    mocks.online = false;
    mocks.waiting.mockResolvedValue(1);
    openSettings("sync");
    await waitFor(() => expect(state()).toBe("offline"));
    expect(screen.getByText("Changes to 1 document are kept on this device. They go online when you are back.")).toBeTruthy();
  });
});

describe("Kept on this device", () => {
  const kept = () => settingRow("kept-here");

  it("removes a copy, and holds on to one with work the server doesn't have", async () => {
    mocks.copies.mockResolvedValue([copy("a"), copy("b", { waiting: true })]);
    openSettings("sync");
    expect(await within(kept()).findByText(KEPT_HERE.waiting)).toBeTruthy();
    expect(within(kept()).queryByRole("button", { name: "Remove Walk b from this device" })).toBeNull();
    mocks.copies.mockResolvedValue([copy("b", { waiting: true })]);
    await act(async () => fireEvent.click(within(kept()).getByRole("button", { name: "Remove Walk a from this device" })));
    expect(mocks.remove.mock.calls).toEqual([["a"]]);
    expect(within(kept()).queryByText("Walk a")).toBeNull();
  });

  it("Remove all leaves what still waits", async () => {
    mocks.copies.mockResolvedValue([copy("a"), copy("b"), copy("c", { waiting: true })]);
    openSettings("sync");
    const all = await within(kept()).findByRole("button", { name: "Remove all" });
    await act(async () => fireEvent.click(all));
    expect(mocks.remove.mock.calls).toEqual([["a"], ["b"]]);
  });

  it("says how to keep one when there is none, and when it can't be read", async () => {
    openSettings("sync");
    expect(await within(kept()).findByText(/Choose Make available offline/)).toBeTruthy();
    cleanup();
    mocks.copies.mockRejectedValue(new Error("no"));
    openSettings("sync");
    expect(await within(kept()).findByRole("alert")).toBeTruthy();
  });
});
