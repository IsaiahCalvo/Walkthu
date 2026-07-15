import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-community/netinfo", () => ({
  default: { addEventListener: vi.fn() },
}));
vi.mock("@/features/capture/masterAudioCapture", () => ({
  recoverMasterAudioCaptureIntents: vi.fn(),
}));
vi.mock("@/storage/localDatabase", () => ({
  getNextOutboxReplay: vi.fn(),
  initializeLocalDatabase: vi.fn(),
}));
vi.mock("@/sync/syncQueue", () => ({ syncOutbox: vi.fn() }));

import { createSyncCoordinator } from "./syncCoordinator";

type NetworkListener = (state: {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}) => void;

const now = Date.parse("2026-07-10T20:00:00.000Z");
let networkListener: NetworkListener | null;
let timerCallback: (() => void) | null;
let timerDelay: number | null;
const deps = {
  initialize: vi.fn(),
  recoverCaptures: vi.fn(),
  sync: vi.fn(),
  getNextReplay: vi.fn(),
  subscribeNetwork: vi.fn((listener: NetworkListener) => {
    networkListener = listener;
    return vi.fn();
  }),
  now: vi.fn(() => now),
  setTimer: vi.fn((callback: () => void, delay: number) => {
    timerCallback = callback;
    timerDelay = delay;
    return 1;
  }),
  clearTimer: vi.fn(),
};

beforeEach(() => {
  networkListener = null;
  timerCallback = null;
  timerDelay = null;
  deps.initialize.mockReset().mockResolvedValue(undefined);
  deps.recoverCaptures.mockReset().mockResolvedValue({ recovered: 0, failed: 0 });
  deps.sync.mockReset().mockResolvedValue({
    synced: 1,
    failed: 0,
    outcome: "completed",
    reason: null,
    delayed: 0,
    deadLettered: 0,
  });
  deps.getNextReplay.mockReset().mockResolvedValue({
    nextAttemptAt: "2026-07-10T20:00:05.000Z",
  });
  deps.subscribeNetwork.mockClear();
  deps.now.mockClear();
  deps.setTimer.mockClear();
  deps.clearTimer.mockClear();
});

describe("mobile sync coordinator", () => {
  it("syncs on reconnect and wakes exactly when the queue head becomes due", async () => {
    const coordinator = createSyncCoordinator("owner-1", deps);
    coordinator.start();

    expect(networkListener).not.toBeNull();
    networkListener?.({ isConnected: true, isInternetReachable: true });
    await vi.waitFor(() => expect(deps.sync).toHaveBeenCalledTimes(1));

    expect(deps.initialize).toHaveBeenCalledTimes(1);
    expect(deps.recoverCaptures).toHaveBeenCalledWith("owner-1");
    expect(deps.sync).toHaveBeenCalledWith("owner-1");
    expect(deps.getNextReplay).toHaveBeenCalledWith("owner-1");
    expect(deps.setTimer).toHaveBeenCalledTimes(1);
    expect(timerDelay).toBe(5_000);

    timerCallback?.();
    await vi.waitFor(() => expect(deps.sync).toHaveBeenCalledTimes(2));
  });

  it("waits through connected-without-internet and replays once on reachability recovery", async () => {
    deps.getNextReplay.mockResolvedValue(null);
    const coordinator = createSyncCoordinator("owner-1", deps);
    coordinator.start();

    networkListener?.({
      isConnected: true,
      isInternetReachable: false,
    });
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(deps.sync).not.toHaveBeenCalled();
    expect(deps.getNextReplay).not.toHaveBeenCalled();
    expect(deps.setTimer).not.toHaveBeenCalled();

    networkListener?.({
      isConnected: true,
      isInternetReachable: true,
    });
    await vi.waitFor(() => expect(deps.sync).toHaveBeenCalledTimes(1));

    networkListener?.({
      isConnected: true,
      isInternetReachable: true,
    });
    await Promise.resolve();
    expect(deps.sync).toHaveBeenCalledTimes(1);
  });

  it("does not hot-loop a due queue when sync detects an offline race", async () => {
    deps.sync.mockResolvedValueOnce({
      synced: 0,
      failed: 0,
      outcome: "offline",
      reason: "no_internet",
      delayed: 0,
      deadLettered: 0,
    });
    deps.getNextReplay.mockResolvedValue({ nextAttemptAt: null });
    const coordinator = createSyncCoordinator("owner-1", deps);
    coordinator.start();

    networkListener?.({
      isConnected: true,
      isInternetReachable: null,
    });
    await vi.waitFor(() => expect(deps.sync).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    await Promise.resolve();

    expect(deps.getNextReplay).not.toHaveBeenCalled();
    expect(deps.setTimer).not.toHaveBeenCalled();
  });

  it("clears scheduled work and ignores network changes after stop", async () => {
    const unsubscribe = vi.fn();
    deps.subscribeNetwork.mockImplementationOnce((listener: NetworkListener) => {
      networkListener = listener;
      return unsubscribe;
    });
    const coordinator = createSyncCoordinator("owner-1", deps);
    coordinator.start();
    networkListener?.({ isConnected: true, isInternetReachable: true });
    await vi.waitFor(() => expect(deps.setTimer).toHaveBeenCalledTimes(1));

    coordinator.stop();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(deps.clearTimer).toHaveBeenCalledWith(1);

    networkListener?.({ isConnected: false, isInternetReachable: false });
    networkListener?.({ isConnected: true, isInternetReachable: true });
    timerCallback?.();
    await Promise.resolve();
    expect(deps.sync).toHaveBeenCalledTimes(1);
  });
});
