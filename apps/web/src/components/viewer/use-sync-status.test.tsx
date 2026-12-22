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
import { beginSaveInFlight, endSaveInFlight } from "@/lib/saves-in-flight";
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

describe("saves on their way up", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("never read as backed up while the server has not answered", async () => {
    const { result } = renderHook(() => useSyncStatus("w1", true));
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(result.current.status.state).toBe("synced");

    act(() => {
      beginSaveInFlight("w1");
      beginSaveInFlight("w1");
    });
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(result.current.status).toMatchObject({ state: "syncing", label: "Saving..." });

    // One of the two is answered: the other still waits, however long.
    act(() => endSaveInFlight("w1"));
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(result.current.status.state).toBe("syncing");
    expect(result.current.status.message).toMatch(/longer than usual/);

    act(() => endSaveInFlight("w1"));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(result.current.status.state).toBe("synced");
  });

  it("a quick save does not flash the dot, and another walk's saves don't count", async () => {
    const { result } = renderHook(() => useSyncStatus("w1", true));
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    const states = new Set<string>();
    act(() => {
      beginSaveInFlight("w1");
      beginSaveInFlight("w2");
    });
    await act(() => vi.advanceTimersByTimeAsync(200));
    states.add(result.current.status.state);
    act(() => endSaveInFlight("w1"));
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    states.add(result.current.status.state);
    act(() => endSaveInFlight("w2"));
    expect([...states]).toEqual(["synced"]);
  });
});
