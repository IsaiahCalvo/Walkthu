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

const now = Date.parse("2026-12-02T18:00:00.000Z");
let networkListener: NetworkListener | null;
let timerCallback: (() => void) | null;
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
  setTimer: vi.fn((callback: () => void, _delay: number) => {
    timerCallback = callback;
    return 1;
  }),
  clearTimer: vi.fn(),
};

beforeEach(() => {
  networkListener = null;
  timerCallback = null;
  deps.initialize.mockReset().mockResolvedValue(undefined);
  deps.recoverCaptures.mockReset().mockResolvedValue({ recovered: 0, failed: 0 });
  deps.sync.mockReset();
  deps.getNextReplay.mockReset().mockResolvedValue({
    nextAttemptAt: "2026-12-02T18:00:05.000Z",
  });
  deps.subscribeNetwork.mockClear();
  deps.now.mockClear();
  deps.setTimer.mockClear();
  deps.clearTimer.mockClear();
});

describe("mobile sync after session_changed abort", () => {
  it("keeps draining the outbox once the same account is signed in again without a network blip", async () => {
    deps.sync
      .mockResolvedValueOnce({
        synced: 1,
        failed: 0,
        outcome: "completed",
        reason: null,
        delayed: 0,
        deadLettered: 0,
      })
      .mockResolvedValueOnce({
        synced: 0,
        failed: 0,
        outcome: "aborted",
        reason: "session_changed",
        delayed: 0,
        deadLettered: 0,
      })
      .mockResolvedValue({
        synced: 1,
        failed: 0,
        outcome: "completed",
        reason: null,
        delayed: 0,
        deadLettered: 0,
      });

    const coordinator = createSyncCoordinator("owner-1", deps);
    coordinator.start();
    networkListener?.({ isConnected: true, isInternetReachable: true });
    await vi.waitFor(() => expect(deps.sync).toHaveBeenCalledTimes(1));

    const replayTimer = timerCallback;
    timerCallback = null;
    replayTimer?.();
    await vi.waitFor(() => expect(deps.sync).toHaveBeenCalledTimes(2));

    // Session is valid again for the same owner; network never dropped.
    // Outbox work must resume via the scheduled retry without waiting for a NetInfo reconnect edge.
    await vi.waitFor(
      () => {
        if (timerCallback) {
          const retry = timerCallback;
          timerCallback = null;
          retry();
        }
        expect(deps.sync).toHaveBeenCalledTimes(3);
      },
      {
        timeout: 1_000,
      },
    );
  });

  it("supports immediate resume() for the same user while keeping the offline hot-loop guard for outcome 'offline'", async () => {
    deps.sync
      .mockResolvedValueOnce({
        synced: 0,
        failed: 0,
        outcome: "aborted",
        reason: "session_changed",
        delayed: 0,
        deadLettered: 0,
      })
      .mockResolvedValueOnce({
        synced: 1,
        failed: 0,
        outcome: "completed",
        reason: null,
        delayed: 0,
        deadLettered: 0,
      })
      .mockResolvedValueOnce({
        synced: 0,
        failed: 0,
        outcome: "offline",
        reason: "no_internet",
        delayed: 0,
        deadLettered: 0,
      });

    const coordinator = createSyncCoordinator("owner-1", deps);
    coordinator.start();
    networkListener?.({ isConnected: true, isInternetReachable: true });
    await vi.waitFor(() => expect(deps.sync).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(deps.setTimer).toHaveBeenCalledTimes(1));

    // Auth token refresh for the same user can nudge resume() immediately without waiting for backoff.
    coordinator.resume();
    await vi.waitFor(() => expect(deps.sync).toHaveBeenCalledTimes(2));

    // When outcome is "offline", the hot-loop guard clears connected and schedules nothing.
    deps.setTimer.mockClear();
    const nextTimer = timerCallback;
    timerCallback = null;
    nextTimer?.();
    await vi.waitFor(() => expect(deps.sync).toHaveBeenCalledTimes(3));
    await Promise.resolve();
    await Promise.resolve();
    expect(deps.setTimer).not.toHaveBeenCalled();
  });
});
