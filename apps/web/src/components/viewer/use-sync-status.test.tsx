// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ upsertNodeNotesAction: vi.fn() }));
vi.mock("@/app/actions/node-actions", () => ({
  updateNodeAction: vi.fn(),
  deleteNodeAction: vi.fn(),
  restoreNodeAction: vi.fn(),
  upsertNodeNotesAction: mocks.upsertNodeNotesAction,
  upsertWalkthroughNotesAction: vi.fn(),
}));
vi.mock("@/lib/use-signed-out", () => ({ useSignedOut: () => false }));
vi.mock("@/lib/pending-media", () => ({ countPendingMedia: async () => 0 }));
vi.mock("@/lib/pending-recordings", () => ({
  countPendingRecordings: async () => 0,
  requestPendingRecordingsRetry: () => {},
  subscribePendingRecordings: () => () => {},
}));

import { DRAFT_RETRY_MS, useResendDraftsWhenOnline } from "./pin-layer/draft-resend";
import { dropPendingNodeChange, queueNodeChange } from "./pin-layer/node-change-outbox";
import { draftKey, readDraft, writeDraft } from "./pin-layer/pin-draft-persistence";
import { useSyncStatus } from "./use-sync-status";

describe("a save that failed with the device online (#1002)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
    mocks.upsertNodeNotesAction.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("the save status says so at once, and again when it lands", async () => {
    const { result } = renderHook(() => useSyncStatus("w1", true));
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    const upToDate = result.current.status;
    await act(async () => {
      queueNodeChange("w1", "n1", { fields: { location: "Lobby" } });
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(result.current.status).not.toEqual(upToDate);
    await act(async () => {
      dropPendingNodeChange("w1", "n1");
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(result.current.status).toEqual(upToDate);
  });

  it("typed notes are sent again by themselves, but refused ones are not sent over and over", async () => {
    const key = draftKey.node("w1", "n1", "notes");
    mocks.upsertNodeNotesAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    mocks.upsertNodeNotesAction.mockResolvedValueOnce({ ok: true, updatedAt: "now" });
    mocks.upsertNodeNotesAction.mockResolvedValue({ ok: false, reason: "Node not found." });
    writeDraft(key, "check the lock");
    renderHook(() => useResendDraftsWhenOnline("w1", true));
    await vi.advanceTimersByTimeAsync(0);
    expect(readDraft(key)).toBe("check the lock");

    await vi.advanceTimersByTimeAsync(DRAFT_RETRY_MS);
    expect(readDraft(key)).toBeNull();
    expect(mocks.upsertNodeNotesAction).toHaveBeenCalledTimes(2);

    writeDraft(key, "a second note");
    await vi.advanceTimersByTimeAsync(DRAFT_RETRY_MS * 4);
    expect(mocks.upsertNodeNotesAction).toHaveBeenCalledTimes(3);
    expect(readDraft(key)).toBe("a second note");
  });
});
