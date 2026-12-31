import { describe, expect, it, vi } from "vitest";

vi.mock("./masterAudioCapture", () => ({
  clearActiveRecordingId: vi.fn(),
  journalProvisionalMasterAudioCapture: vi.fn(),
  markActiveRecordingId: vi.fn(),
  persistMasterAudioCapture: vi.fn(),
}));

import {
  createActiveAudioCaptureController,
  type ActiveRecordingRecorder,
} from "./activeAudioCapture";

function createFakeRecorder(overrides?: {
  uri?: string | null;
  durationMillis?: number;
  isRecording?: boolean;
  onStop?: () => Promise<void>;
}) {
  const state = {
    uri: overrides?.uri === undefined ? "file:///cache/take-1.m4a" : overrides.uri,
    durationMillis: overrides?.durationMillis ?? 12_500,
    isRecording: overrides?.isRecording ?? true,
  };
  const stop = vi.fn(async () => {
    if (overrides?.onStop) await overrides.onStop();
    state.isRecording = false;
  });
  const recorder: ActiveRecordingRecorder = {
    get uri() {
      return state.uri;
    },
    prepareToRecordAsync: vi.fn().mockResolvedValue(undefined),
    record: vi.fn(),
    stop,
    getStatus: vi.fn(() => ({
      durationMillis: state.durationMillis,
      isRecording: state.isRecording,
    })),
  };
  return { recorder, state, stop };
}

function makeDeps(nowStart = Date.parse("2026-12-02T18:00:00.000Z")) {
  let currentNow = nowStart;
  const activeIds = new Set<string>();
  const deps = {
    createUuid: vi.fn(() => "rec-uuid-1"),
    now: vi.fn(() => currentNow),
    measureAudioFileDurationMs: vi.fn(async () => 4_200),
    journalProvisionalMasterAudioCapture: vi.fn(async (input) => ({
      recordingId: input.recordingId,
      localPath: `file:///documents/walkthroughs/${input.walkthroughId}/audio/${input.recordingId}.m4a`,
      storagePath: `${input.ownerId}/walkthroughs/${input.walkthroughId}/recording-uploads/${input.recordingId}.m4a`,
    })),
    persistMasterAudioCapture: vi.fn(async (input) => ({
      recordingId: input.recordingId ?? "rec-uuid-1",
      localPath: `file:///documents/walkthroughs/${input.walkthroughId}/audio/${input.recordingId ?? "rec-uuid-1"}.m4a`,
    })),
    markActiveRecordingId: vi.fn((id: string) => {
      activeIds.add(id);
    }),
    clearActiveRecordingId: vi.fn((id: string) => {
      activeIds.delete(id);
    }),
  };
  return {
    deps,
    activeIds,
    advanceNow(ms: number) {
      currentNow += ms;
    },
  };
}

async function startTestRecording(
  controller: ReturnType<typeof createActiveAudioCaptureController>,
  recorder: ActiveRecordingRecorder,
  options?: { allowBackground?: boolean; ownerId?: string; walkthroughId?: string; platform?: "android" | "ios" },
) {
  controller.setRecorder(recorder);
  const started = await controller.start({
    ownerId: options?.ownerId ?? "owner-1",
    walkthroughId: options?.walkthroughId ?? "wt-1",
    platform: options?.platform ?? "android",
    androidApiLevel: 34,
    requestMicrophonePermission: async () => ({ granted: true }),
    chooseBackgroundRecording: async () => options?.allowBackground ?? true,
    requestNotificationPermission: async () =>
      options?.allowBackground === false ? "denied" : "granted",
    configureAudioMode: async () => {},
  });
  expect(started).toMatchObject({ executed: true, recordingId: "rec-uuid-1" });
}

describe("active audio capture lifecycle (#624, #634)", () => {
  it("runs Stop-and-keep and creates a recovery intent before closing CaptureScreen on Back", async () => {
    const { deps, advanceNow } = makeDeps();
    const { recorder } = createFakeRecorder({ durationMillis: 15_000 });
    const controller = createActiveAudioCaptureController(deps);
    const events: string[] = [];

    deps.persistMasterAudioCapture.mockImplementation(async (input) => {
      events.push("persist");
      return {
        recordingId: input.recordingId ?? "rec-uuid-1",
        localPath: "file:///documents/walkthroughs/wt-1/audio/rec-uuid-1.m4a",
      };
    });

    await startTestRecording(controller, recorder);
    expect(deps.journalProvisionalMasterAudioCapture).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: "rec-uuid-1",
        ownerId: "owner-1",
        walkthroughId: "wt-1",
        sourceUri: "file:///cache/take-1.m4a",
      }),
    );

    advanceNow(15_000);
    const outcome = await controller.handleBack(() => {
      events.push("onClose");
    });

    expect(outcome).toMatchObject({
      ok: true,
      durationMs: 15_000,
      capture: { recordingId: "rec-uuid-1" },
    });
    expect(events).toEqual(["persist", "onClose"]);
    expect(controller.getSnapshot().active).toBeNull();
  });

  it("keeps the take for the original owner when a session change interrupts a recording", async () => {
    const { deps, advanceNow } = makeDeps();
    const { recorder } = createFakeRecorder({ durationMillis: 22_000 });
    const controller = createActiveAudioCaptureController(deps);

    await startTestRecording(controller, recorder, {
      ownerId: "owner-1",
      walkthroughId: "wt-1",
    });

    advanceNow(22_000);
    const outcome = await controller.stopAndKeepIfRecording();

    expect(outcome).toMatchObject({
      ok: true,
      ownerId: "owner-1",
      walkthroughId: "wt-1",
      durationMs: 22_000,
      capture: { recordingId: "rec-uuid-1" },
    });
    expect(deps.persistMasterAudioCapture).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: "rec-uuid-1",
        ownerId: "owner-1",
        walkthroughId: "wt-1",
        durationMs: 22_000,
      }),
    );
  });

  it("stops and keeps immediately on AppState background/inactive when background recording is off", async () => {
    const { deps, advanceNow } = makeDeps();
    const { recorder } = createFakeRecorder({ durationMillis: 0 });
    const controller = createActiveAudioCaptureController(deps);

    await startTestRecording(controller, recorder, { allowBackground: false });

    // Simulate 5 minutes of wall-clock time while the truncated file only holds 4.2s of audio.
    advanceNow(5 * 60_000);
    const outcome = await controller.handleAppStateChange("background");

    expect(outcome).toMatchObject({
      ok: true,
      durationMs: 4_200,
      capture: { recordingId: "rec-uuid-1" },
    });
    expect(deps.measureAudioFileDurationMs).toHaveBeenCalledWith(
      "file:///cache/take-1.m4a",
    );
    expect(deps.persistMasterAudioCapture).toHaveBeenCalledWith(
      expect.objectContaining({
        durationMs: 4_200,
      }),
    );
  });

  it("updates the durable provisional intent on background when background recording is allowed, and stops if OS suspends the mic", async () => {
    const { deps, advanceNow } = makeDeps();
    const { recorder, state } = createFakeRecorder({
      durationMillis: 9_000,
      isRecording: true,
    });
    const controller = createActiveAudioCaptureController(deps);

    await startTestRecording(controller, recorder, { allowBackground: true });
    deps.journalProvisionalMasterAudioCapture.mockClear();

    advanceNow(9_000);
    const bgOutcome = await controller.handleAppStateChange("background");
    expect(bgOutcome).toBeNull();
    expect(controller.getSnapshot().active).not.toBeNull();
    expect(deps.journalProvisionalMasterAudioCapture).toHaveBeenCalledWith(
      expect.objectContaining({
        recordingId: "rec-uuid-1",
        durationMs: 9_000,
      }),
    );

    // OS suspends the mic while in background; returning to active finalizes with file duration (not wall clock).
    state.isRecording = false;
    state.durationMillis = 0;
    advanceNow(180_000);
    const fgOutcome = await controller.handleAppStateChange("active");

    expect(fgOutcome).toMatchObject({
      ok: true,
      durationMs: 4_200,
    });
    expect(deps.persistMasterAudioCapture).toHaveBeenCalledTimes(1);
  });

  it("waits for an in-flight Stop when Back is tapped right after Stop without duplicating the take", async () => {
    const { deps } = makeDeps();
    let releaseStop!: () => void;
    const stopGate = new Promise<void>((resolve) => {
      releaseStop = resolve;
    });
    const { recorder } = createFakeRecorder({
      durationMillis: 8_000,
      onStop: () => stopGate,
    });
    const controller = createActiveAudioCaptureController(deps);
    const events: string[] = [];

    await startTestRecording(controller, recorder);

    const stopPromise = controller.stopAndKeep();
    const backPromise = controller.handleBack(() => {
      events.push("onClose");
    });

    expect(events).toEqual([]);
    releaseStop();

    const [stopResult, backResult] = await Promise.all([stopPromise, backPromise]);
    expect(stopResult).toMatchObject({ executed: true, result: { ok: true } });
    expect(backResult).toMatchObject({ ok: true, durationMs: 8_000 });
    expect(events).toEqual(["onClose"]);
    expect(deps.persistMasterAudioCapture).toHaveBeenCalledTimes(1);
  });
});

describe("pausing a take (KAL-1080)", () => {
  function pausable() {
    const { recorder, state } = createFakeRecorder({ durationMillis: 5_000 });
    recorder.pause = vi.fn(() => {
      state.isRecording = false;
    });
    vi.mocked(recorder.record).mockImplementation(() => {
      state.isRecording = true;
    });
    const made = makeDeps();
    return { recorder, state, ...made, controller: createActiveAudioCaptureController(made.deps) };
  }

  it("keeps one file and adds up the pauses", async () => {
    const { recorder, controller, advanceNow, deps } = pausable();
    await startTestRecording(controller, recorder);
    expect(await controller.pause()).toBe(true);
    const pausedAtMs = controller.getSnapshot().active?.pausedAtMs;
    expect(pausedAtMs).toBe(deps.now());
    advanceNow(7_000);
    expect(await controller.pause()).toBe(true);
    expect(controller.getSnapshot().active?.pausedAtMs).toBe(pausedAtMs);
    expect(await controller.resume()).toBe(true);
    expect(controller.getSnapshot().active).toMatchObject({ pausedAtMs: null, pausedMs: 7_000 });
    advanceNow(1_000);
    await controller.pause();
    advanceNow(500);
    await controller.resume();
    expect(controller.getSnapshot().active?.pausedMs).toBe(7_500);
    expect(recorder.prepareToRecordAsync).toHaveBeenCalledTimes(1);
    const stopped = await controller.stopAndKeep();
    expect(stopped).toMatchObject({ executed: true, result: { ok: true, durationMs: 5_000 } });
  });

  it("stays paused when the recorder can't go on", async () => {
    const { recorder, controller, state } = pausable();
    await startTestRecording(controller, recorder);
    await controller.pause();
    vi.mocked(recorder.record).mockImplementation(() => {
      state.isRecording = false;
    });
    expect(await controller.resume()).toBe(false);
    expect(controller.getSnapshot().active?.pausedAtMs).not.toBeNull();
  });

  it("is saved when an iPhone app is left while paused, and waits on Android", async () => {
    for (const platform of ["ios", "android"] as const) {
      const { recorder, controller, deps } = pausable();
      await startTestRecording(controller, recorder, { platform });
      await controller.pause();
      // Control Center over the app leaves the take alone.
      expect(await controller.handleAppStateChange("inactive")).toBeNull();
      const outcome = await controller.handleAppStateChange("background");
      if (platform === "ios") {
        expect(outcome).toMatchObject({ ok: true, durationMs: 5_000 });
        expect(controller.getSnapshot().active).toBeNull();
      } else {
        expect(outcome).toBeNull();
        expect(await controller.handleAppStateChange("active")).toBeNull();
        expect(deps.persistMasterAudioCapture).not.toHaveBeenCalled();
      }
    }
  });
});
