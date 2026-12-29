// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  flushPendingWalkthroughRenames,
  listPendingWalkthroughRenames,
  pendingWalkthroughRenameCount,
  resumePendingWalkthroughRenames,
  saveWalkthroughRename,
  WALKTHROUGH_RENAME_REFUSED_EVENT,
  withPendingWalkthroughRenames,
} from "./walkthrough-rename-outbox";

const mockRename = vi.fn();
const mockAnnounce = vi.fn();

vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  renameWalkthroughAction: (input: unknown) => mockRename(input),
}));
vi.mock("@/lib/walkthrough-rename-sync", () => ({
  announceWalkthroughRename: (...args: unknown[]) => mockAnnounce(...args),
}));

const walk = "00000000-0000-4000-8000-000000000001";

function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
}

async function comeBackOnline() {
  setOnline(true);
  window.dispatchEvent(new Event("online"));
  await flushPendingWalkthroughRenames();
}

beforeEach(() => {
  window.localStorage.clear();
  setOnline(true);
});

afterEach(() => {
  window.localStorage.clear();
  delete (window.navigator as { onLine?: boolean }).onLine;
  mockRename.mockReset();
  mockAnnounce.mockReset();
});

describe("walk rename outbox (#1029)", () => {
  it("keeps an offline rename on this device and sends it when the connection is back", async () => {
    setOnline(false);

    await expect(saveWalkthroughRename({ walkthroughId: walk, name: "P27-OFF-WALK", expectedName: "Old" }))
      .resolves.toEqual({ ok: true, queued: true });
    expect(mockRename).not.toHaveBeenCalled();
    expect(pendingWalkthroughRenameCount(walk)).toBe(1);
    expect(withPendingWalkthroughRenames([{ id: walk, name: "Old" }])).toEqual([{ id: walk, name: "P27-OFF-WALK" }]);

    mockRename.mockResolvedValue({ ok: true, updatedAt: "2026-12-12T00:00:00Z" });
    await comeBackOnline();

    expect(mockRename).toHaveBeenCalledWith({ walkthroughId: walk, name: "P27-OFF-WALK", expectedName: "Old" });
    expect(pendingWalkthroughRenameCount(walk)).toBe(0);
    expect(mockAnnounce).toHaveBeenLastCalledWith(walk, "P27-OFF-WALK");
  });

  it("puts an older rename that fails late under the newer one (KAL-1048)", async () => {
    let lose = (_: Error) => {};
    mockRename.mockImplementationOnce(() => new Promise((_, reject) => { lose = reject; }));
    mockRename.mockResolvedValue({ ok: true, updatedAt: "2026-12-29T00:00:00Z" });
    const older = saveWalkthroughRename({ walkthroughId: walk, name: "Second", expectedName: "First" });
    await expect(saveWalkthroughRename({ walkthroughId: walk, name: "Third", expectedName: "Second" }))
      .resolves.toEqual({ ok: true, queued: true });
    lose(new TypeError("Failed to fetch"));
    await expect(older).resolves.toEqual({ ok: true, queued: true });
    await flushPendingWalkthroughRenames();
    expect(mockRename).toHaveBeenCalledTimes(2);
    expect(mockRename).toHaveBeenLastCalledWith({ walkthroughId: walk, name: "Third", expectedName: "First" });
    expect(pendingWalkthroughRenameCount(walk)).toBe(0);
  });

  it("keeps the rename when the request fails to reach the server", async () => {
    mockRename.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(saveWalkthroughRename({ walkthroughId: walk, name: "New", expectedName: "Old" }))
      .resolves.toEqual({ ok: true, queued: true });
    expect(listPendingWalkthroughRenames()).toEqual([
      { walkthroughId: walk, name: "New", expectedName: "Old", mine: ["New"] },
    ]);
  });

  it("keeps the rename when the connection drops before the answer", async () => {
    mockRename.mockReturnValueOnce(new Promise(() => {}));

    const saving = saveWalkthroughRename({ walkthroughId: walk, name: "New", expectedName: "Old" });
    setOnline(false);
    window.dispatchEvent(new Event("offline"));

    await expect(saving).resolves.toEqual({ ok: true, queued: true });
    expect(pendingWalkthroughRenameCount(walk)).toBe(1);
  });

  it("sends only the last of two offline renames, against the server's name", async () => {
    setOnline(false);
    await saveWalkthroughRename({ walkthroughId: walk, name: "First", expectedName: "Old" });
    await saveWalkthroughRename({ walkthroughId: walk, name: "Second", expectedName: "First" });

    mockRename.mockResolvedValue({ ok: true, updatedAt: "2026-12-12T00:00:00Z" });
    await comeBackOnline();

    expect(mockRename).toHaveBeenCalledTimes(1);
    expect(mockRename).toHaveBeenCalledWith({ walkthroughId: walk, name: "Second", expectedName: "Old" });
  });

  it("counts a rename that already landed before the drop as sent", async () => {
    setOnline(false);
    await saveWalkthroughRename({ walkthroughId: walk, name: "New", expectedName: "Old" });
    const refused = vi.fn();
    window.addEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, refused);

    mockRename.mockResolvedValue({ ok: false, currentName: "New", reason: "renamed elsewhere" });
    await comeBackOnline();
    window.removeEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, refused);

    expect(pendingWalkthroughRenameCount(walk)).toBe(0);
    expect(refused).not.toHaveBeenCalled();
    expect(mockAnnounce).toHaveBeenLastCalledWith(walk, "New");
  });

  it("lets a rename made on another device win and says why", async () => {
    setOnline(false);
    await saveWalkthroughRename({ walkthroughId: walk, name: "Mine", expectedName: "Old" });
    const refused = vi.fn();
    window.addEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, refused);

    mockRename.mockResolvedValue({ ok: false, currentName: "Theirs", reason: "Renamed to Theirs elsewhere." });
    await comeBackOnline();
    window.removeEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, refused);

    expect(pendingWalkthroughRenameCount(walk)).toBe(0);
    expect(mockAnnounce).toHaveBeenLastCalledWith(walk, "Theirs");
    expect((refused.mock.calls[0][0] as CustomEvent).detail).toEqual({
      walkthroughId: walk,
      reason: "Renamed to Theirs elsewhere.",
    });
  });

  it("sends a later rename against an earlier one that landed after the drop", async () => {
    mockRename.mockReturnValueOnce(new Promise(() => {}));
    const saving = saveWalkthroughRename({ walkthroughId: walk, name: "A", expectedName: "Old" });
    setOnline(false);
    window.dispatchEvent(new Event("offline"));
    await saving;
    await saveWalkthroughRename({ walkthroughId: walk, name: "B", expectedName: "A" });
    const refused = vi.fn();
    window.addEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, refused);

    // The server got "A" after all, so "B" against "Old" is turned down.
    mockRename
      .mockResolvedValueOnce({ ok: false, currentName: "A", reason: "renamed elsewhere" })
      .mockResolvedValueOnce({ ok: true, updatedAt: "2026-12-12T00:00:00Z" });
    await comeBackOnline();
    window.removeEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, refused);

    expect(mockRename).toHaveBeenLastCalledWith({ walkthroughId: walk, name: "B", expectedName: "A" });
    expect(pendingWalkthroughRenameCount(walk)).toBe(0);
    expect(refused).not.toHaveBeenCalled();
    expect(mockAnnounce).toHaveBeenLastCalledWith(walk, "B");
  });

  it("lets another device's rename win even when it matches a name this device only kept", async () => {
    setOnline(false);
    await saveWalkthroughRename({ walkthroughId: walk, name: "Lobby", expectedName: "Old" });
    await saveWalkthroughRename({ walkthroughId: walk, name: "Lobby 2", expectedName: "Lobby" });
    const refused = vi.fn();
    window.addEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, refused);

    // "Lobby" never left this device, so the server's "Lobby" came from elsewhere.
    mockRename.mockResolvedValue({ ok: false, currentName: "Lobby", reason: "Renamed to Lobby elsewhere." });
    await comeBackOnline();
    window.removeEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, refused);

    expect(mockRename).toHaveBeenCalledTimes(1);
    expect(pendingWalkthroughRenameCount(walk)).toBe(0);
    expect(refused).toHaveBeenCalledTimes(1);
    expect(mockAnnounce).toHaveBeenLastCalledWith(walk, "Lobby");
  });

  it("sends a rename made while an older one was turned down", async () => {
    setOnline(false);
    await saveWalkthroughRename({ walkthroughId: walk, name: "A", expectedName: "Old" });

    mockRename
      .mockImplementationOnce(async () => {
        await saveWalkthroughRename({ walkthroughId: walk, name: "B", expectedName: "A" });
        return { ok: false, reason: "Save failed." };
      })
      .mockResolvedValueOnce({ ok: true, updatedAt: "2026-12-12T00:00:00Z" });
    await comeBackOnline();

    expect(mockRename).toHaveBeenLastCalledWith({ walkthroughId: walk, name: "B", expectedName: "Old" });
    expect(pendingWalkthroughRenameCount(walk)).toBe(0);
    expect(mockAnnounce).toHaveBeenLastCalledWith(walk, "B");
  });

  it("stays kept while the server is still out of reach", async () => {
    setOnline(false);
    await saveWalkthroughRename({ walkthroughId: walk, name: "New", expectedName: "Old" });

    mockRename.mockRejectedValue(new TypeError("Failed to fetch"));
    await comeBackOnline();

    expect(pendingWalkthroughRenameCount(walk)).toBe(1);
  });

  it("shows and sends a rename kept by an earlier visit", async () => {
    window.localStorage.setItem(
      "walkthru:pending-walk-renames",
      JSON.stringify([{ walkthroughId: walk, name: "Kept", expectedName: "Old" }]),
    );
    mockRename.mockResolvedValue({ ok: true, updatedAt: "2026-12-12T00:00:00Z" });

    resumePendingWalkthroughRenames();
    expect(mockAnnounce).toHaveBeenCalledWith(walk, "Kept");
    await flushPendingWalkthroughRenames();

    expect(mockRename).toHaveBeenCalledWith({ walkthroughId: walk, name: "Kept", expectedName: "Old" });
    expect(pendingWalkthroughRenameCount(walk)).toBe(0);
  });

  it("renames straight away when online", async () => {
    mockRename.mockResolvedValue({ ok: true, updatedAt: "2026-12-12T00:00:00Z" });

    await expect(saveWalkthroughRename({ walkthroughId: walk, name: "New", expectedName: "Old" }))
      .resolves.toEqual({ ok: true, updatedAt: "2026-12-12T00:00:00Z" });
    expect(pendingWalkthroughRenameCount(walk)).toBe(0);
  });
});
