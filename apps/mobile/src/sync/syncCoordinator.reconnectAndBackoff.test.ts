import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-community/netinfo", () => ({ default: {} }));
vi.mock("@/features/capture/masterAudioCapture", () => ({}));
vi.mock("@/storage/localDatabase", () => ({}));
vi.mock("@/sync/syncQueue", () => ({}));

import { createSyncCoordinator } from "./syncCoordinator";
import type { SyncOutboxResult } from "./syncQueue";

const counts = { synced: 0, failed: 0, delayed: 0, deadLettered: 0 };
const abort: SyncOutboxResult = {
  ...counts,
  outcome: "aborted",
  reason: "session_changed",
};
const offline: SyncOutboxResult = {
  ...counts,
  outcome: "offline",
  reason: "no_internet",
};
const done: SyncOutboxResult = { ...counts, outcome: "completed", reason: null };

function setup(sync: () => Promise<SyncOutboxResult>) {
  vi.useFakeTimers();
  type NetworkListener = (state: {
    isConnected: boolean;
    isInternetReachable: boolean;
  }) => void;
  let listener!: NetworkListener;
  const delays: number[] = [];
  const coordinator = createSyncCoordinator("owner-1", {
    initialize: async () => {},
    recoverCaptures: async () => {},
    sync,
    getNextReplay: async () => null,
    subscribeNetwork(next: NetworkListener) {
      listener = next;
      return () => {};
    },
    now: Date.now,
    setTimer(callback: () => void, delay: number) {
      delays.push(delay);
      return setTimeout(callback, delay);
    },
    clearTimer(timer: unknown) {
      clearTimeout(timer as ReturnType<typeof setTimeout>);
    },
  });
  coordinator.start();
  const network = (up: boolean) =>
    listener({ isConnected: up, isInternetReachable: up });
  network(true);
  return { coordinator, network, delays };
}

afterEach(() => vi.useRealTimers());

describe("PR #638 review findings — sync coordinator reconnect and bounded abort retries", () => {
  it("Finding 4: triggers a follow-up sync when a reconnect arrives mid-run and ignores a stale offline result", async () => {
    let resolveFirst!: (result: SyncOutboxResult) => void;
    const first = new Promise<SyncOutboxResult>((resolve) => {
      resolveFirst = resolve;
    });
    const sync = vi
      .fn<() => Promise<SyncOutboxResult>>(async () => done)
      .mockImplementationOnce(() => first);
    const { network } = setup(sync);

    await vi.advanceTimersByTimeAsync(0);
    expect(sync).toHaveBeenCalledTimes(1);

    // Network drops and recovers while the first sync call is still in flight.
    network(false);
    network(true);

    // The earlier run settles with a stale offline outcome.
    resolveFirst(offline);
    await vi.advanceTimersByTimeAsync(0);

    // Newer online state must not be overwritten and must run a follow-up pass.
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it("Finding 8: stops automatic retries after bounded session mismatches and resumes on auth or network events", async () => {
    const sync = vi.fn<() => Promise<SyncOutboxResult>>(async () => abort);
    const { coordinator, network, delays } = setup(sync);

    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(delays).toEqual([2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
    expect(sync).toHaveBeenCalledTimes(7);
    expect(vi.getTimerCount()).toBe(0);

    // Auth refresh (resume) wakes the coordinator without needing a network drop.
    sync.mockResolvedValueOnce(done);
    coordinator.resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(sync).toHaveBeenCalledTimes(8);

    // Re-exhaust retries, then verify a network reconnect also wakes it up.
    await vi.advanceTimersByTimeAsync(0);
    sync.mockResolvedValue(abort);
    coordinator.resume();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(vi.getTimerCount()).toBe(0);
    const callsWhenParked = sync.mock.calls.length;

    sync.mockResolvedValueOnce(done);
    network(false);
    network(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(sync).toHaveBeenCalledTimes(callsWhenParked + 1);
  });
});
