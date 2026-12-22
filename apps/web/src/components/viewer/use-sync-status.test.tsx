// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(),
  deleteNodeAction: vi.fn(),
  restoreNodeAction: vi.fn(),
  upsertNodeNotesAction: vi.fn(),
  upsertWalkthroughNotesAction: vi.fn(),
}));
vi.mock("@/lib/use-signed-out", () => ({ useSignedOut: () => false }));
vi.mock("@/lib/pending-media", () => ({ countPendingMedia: async () => 0 }));
vi.mock("@/lib/pending-recordings", () => ({
  countPendingRecordings: async () => 0,
  requestPendingRecordingsRetry: () => {},
  subscribePendingRecordings: () => () => {},
}));

import { queueNodeChange } from "./pin-layer/node-change-outbox";
import { useSyncStatus } from "./use-sync-status";

describe("a save that failed with the device online (#1002)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("the save status says so at once", async () => {
    const { result } = renderHook(() => useSyncStatus("w1", true));
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    const upToDate = result.current.status;
    await act(async () => {
      queueNodeChange("w1", "n1", { fields: { location: "Lobby" } });
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(result.current.status).not.toEqual(upToDate);
  });
});
