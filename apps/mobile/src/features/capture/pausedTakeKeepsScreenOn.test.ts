import { beforeEach, describe, expect, it, vi } from "vitest";

const keepAwake = vi.hoisted(() => ({
  activateKeepAwakeAsync: vi.fn(async () => {}),
  deactivateKeepAwake: vi.fn(async () => {}),
}));
vi.mock("expo-keep-awake", () => keepAwake);
vi.mock("./activeAudioCapture", () => ({ activeAudioCapture: {} }));

import type { ActiveRecordingSession } from "./activeAudioCapture";
import { keepScreenOnWhilePaused } from "./pausedTakeKeepsScreenOn";

describe("the screen stays on during a pause, on an iPhone", () => {
  beforeEach(() => vi.clearAllMocks());

  function follow(endsIfLeftPaused: boolean) {
    let active: ActiveRecordingSession | null = null;
    let tell = () => {};
    keepScreenOnWhilePaused({
      getSnapshot: () => ({ active, starting: false, stopping: false, stopShownFor: [] }),
      subscribe: (listener) => {
        tell = listener;
        return () => {};
      },
    });
    return (take: { pausedAtMs: number | null } | null) => {
      active = take && ({ ...take, endsIfLeftPaused } as ActiveRecordingSession);
      tell();
    };
  }

  it("from Pause to Resume, or to the end of the take", () => {
    const set = follow(true);
    set({ pausedAtMs: null });
    expect(keepAwake.activateKeepAwakeAsync).not.toHaveBeenCalled();
    set({ pausedAtMs: 1 });
    set({ pausedAtMs: 1 });
    expect(keepAwake.activateKeepAwakeAsync).toHaveBeenCalledTimes(1);
    set({ pausedAtMs: null });
    expect(keepAwake.deactivateKeepAwake).toHaveBeenCalledTimes(1);
    set({ pausedAtMs: 2 });
    set(null);
    expect(keepAwake.deactivateKeepAwake).toHaveBeenCalledTimes(2);
  });

  it("not on Android, where the take waits with the screen off", () => {
    follow(false)({ pausedAtMs: 1 });
    expect(keepAwake.activateKeepAwakeAsync).not.toHaveBeenCalled();
  });
});
