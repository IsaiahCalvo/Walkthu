// @vitest-environment jsdom

import { afterEach, expect, it, vi } from "vitest";
import {
  flushPendingWalkthroughRenames,
  pendingWalkthroughRenameCount,
  saveWalkthroughRename,
} from "./walkthrough-rename-outbox";

const mockRename = vi.fn();

vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  renameWalkthroughAction: (input: unknown) => mockRename(input),
}));
vi.mock("@/lib/walkthrough-rename-sync", () => ({ announceWalkthroughRename: vi.fn() }));

const walk = "00000000-0000-4000-8000-000000000001";

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

it("tries a rename kept while online again without waiting for an online event (#1029)", async () => {
  vi.useFakeTimers();
  mockRename
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValueOnce({ ok: true, updatedAt: "2026-12-12T00:00:00Z" });

  await expect(saveWalkthroughRename({ walkthroughId: walk, name: "New", expectedName: "Old" }))
    .resolves.toEqual({ ok: true, queued: true });
  expect(pendingWalkthroughRenameCount(walk)).toBe(1);

  expect(mockRename).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(30_000);
  // The retry's own flush is still on its way: wait for it.
  await flushPendingWalkthroughRenames();

  expect(mockRename).toHaveBeenLastCalledWith({ walkthroughId: walk, name: "New", expectedName: "Old" });
  expect(pendingWalkthroughRenameCount(walk)).toBe(0);
});
