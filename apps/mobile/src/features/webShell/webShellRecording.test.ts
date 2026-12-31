import { describe, expect, it, vi } from "vitest";
import type { ShellToWebMessage } from "@walkthrough/shared";
import type {
  ActiveAudioCaptureSnapshot,
  ActiveRecordingSession,
  StopAndKeepResult,
} from "@/features/capture/activeAudioCapture";
import { createWebShellRecordingBridge, recordStateOf, type WebShellCapture } from "./webShellRecording";

function take(walkthroughId: string): ActiveRecordingSession {
  return {
    recordingId: `rec-${walkthroughId}`,
    ownerId: "u1",
    walkthroughId,
    startedAtMs: 1000,
    allowsBackgroundRecording: true,
    notice: null,
    levelSamples: [],
    recorder: { pause: () => {} } as ActiveRecordingSession["recorder"],
    pausedAtMs: null,
    pausedMs: 0,
    endsIfLeftPaused: true,
  };
}

function fakeCapture() {
  let snapshot: ActiveAudioCaptureSnapshot = { active: null, starting: false, stopping: false, stopShownFor: [] };
  const listeners = new Set<() => void>();
  const set = (next: Partial<ActiveAudioCaptureSnapshot>) => {
    snapshot = { ...snapshot, ...next };
    for (const l of listeners) l();
  };
  const released = vi.fn();
  const capture: WebShellCapture & { set: typeof set; released: typeof released; claims: string[] } = {
    set,
    released,
    claims: [],
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    claimStopControl(recordingId) {
      capture.claims.push(recordingId);
      return released;
    },
    start: vi.fn(async (input) => {
      set({ starting: true });
      set({ starting: false, active: take(input.walkthroughId) });
      return { executed: true as const, result: { ok: true as const, backgroundRecording: true, notice: null } };
    }),
    stopAndKeep: vi.fn(async () => {
      const current = snapshot.active!;
      set({ stopping: true });
      set({ stopping: false, active: null });
      const result: StopAndKeepResult = {
        ok: true,
        capture: { recordingId: current.recordingId, localPath: "/x.m4a" },
        durationMs: 5000,
        levelSamples: [],
        ownerId: "u1",
        walkthroughId: current.walkthroughId,
      };
      return { executed: true as const, result };
    }),
    pause: vi.fn(async () => {
      set({ active: { ...snapshot.active!, pausedAtMs: 4000 } });
      return true;
    }),
    resume: vi.fn(async () => {
      set({ active: { ...snapshot.active!, pausedAtMs: null, pausedMs: 2000 } });
      return true;
    }),
    handleAppStateChange: vi.fn(async () => null),
  };
  return capture;
}

function bridgeWith(capture: ReturnType<typeof fakeCapture>) {
  const sent: ShellToWebMessage[] = [];
  const afterKeep = vi.fn();
  const bridge = createWebShellRecordingBridge({
    capture,
    startInput: (walkthroughId) => ({ walkthroughId }) as never,
    afterKeep,
    persistFailureText: () => "Master audio could not be saved.",
    send: (m) => sent.push(m),
  });
  return { bridge, sent, afterKeep };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("the phone records for the web screens", () => {
  it("starts on the page's Start and tells the page each step", async () => {
    const capture = fakeCapture();
    const { bridge, sent } = bridgeWith(capture);
    bridge.handle({ v: 1, type: "record", action: "start", walkthroughId: "w1" });
    await flush();
    expect(sent.map((m) => (m.type === "record-state" ? m.phase : m.type === "record-result" ? `result:${m.ok}` : m.type))).toEqual([
      "starting",
      "recording",
      "result:true",
    ]);
    expect(sent[1]).toMatchObject({ walkthroughId: "w1", startedAtMs: 1000 });
  });

  it("keeps and uploads the take on Stop", async () => {
    const capture = fakeCapture();
    capture.set({ active: take("w1") });
    const { bridge, sent, afterKeep } = bridgeWith(capture);
    bridge.handle({ v: 1, type: "record", action: "stop", walkthroughId: "w1" });
    await flush();
    expect(afterKeep).toHaveBeenCalledWith(expect.objectContaining({ walkthroughId: "w1", durationMs: 5000 }));
    expect(sent.at(-1)).toEqual({ v: 1, type: "record-result", action: "stop", walkthroughId: "w1", ok: true, message: null });
    expect(sent.at(-2)).toMatchObject({ type: "record-state", phase: "idle", walkthroughId: null });
  });

  it("pauses and goes on, and tells the page both times", async () => {
    const capture = fakeCapture();
    capture.set({ active: take("w1") });
    const { bridge, sent } = bridgeWith(capture);
    bridge.handle({ v: 1, type: "record", action: "pause", walkthroughId: "w1" });
    await flush();
    expect(sent).toEqual([expect.objectContaining({ phase: "recording", canPause: true, pausedAtMs: 4000, pausedMs: 0 })]);
    bridge.handle({ v: 1, type: "record", action: "resume", walkthroughId: "w1" });
    await flush();
    expect(sent.at(-1)).toMatchObject({ phase: "recording", pausedAtMs: null, pausedMs: 2000 });
    // Another walk's page can't pause this take.
    bridge.handle({ v: 1, type: "record", action: "pause", walkthroughId: "w2" });
    await flush();
    expect(capture.pause).toHaveBeenCalledTimes(1);
  });

  it("says so when a take can't go on", async () => {
    const capture = fakeCapture();
    capture.set({ active: { ...take("w1"), pausedAtMs: 4000 } });
    capture.resume = vi.fn(async () => {
      throw new Error("a phone call holds the microphone");
    });
    const { bridge, sent } = bridgeWith(capture);
    bridge.handle({ v: 1, type: "record", action: "resume", walkthroughId: "w1" });
    await flush();
    expect(sent).toEqual([
      { v: 1, type: "record-result", action: "resume", walkthroughId: "w1", ok: false, message: "The recording could not go on. Try Resume again." },
    ]);
  });

  it("refuses a second Start while a take is on", async () => {
    const capture = fakeCapture();
    capture.set({ active: take("w2") });
    const { bridge, sent } = bridgeWith(capture);
    bridge.handle({ v: 1, type: "record", action: "start", walkthroughId: "w1" });
    await flush();
    expect(capture.start).not.toHaveBeenCalled();
    expect(sent).toEqual([
      { v: 1, type: "record-result", action: "start", walkthroughId: "w1", ok: false, message: "A recording is already on. End it first." },
    ]);
  });

  it("passes on why Start failed", async () => {
    const capture = fakeCapture();
    capture.start = vi.fn(async () => ({ executed: true as const, result: { ok: false as const, alert: "Microphone access is off." } }));
    const { bridge, sent } = bridgeWith(capture);
    bridge.handle({ v: 1, type: "record", action: "start", walkthroughId: "w1" });
    await flush();
    expect(sent).toContainEqual({ v: 1, type: "record-result", action: "start", walkthroughId: "w1", ok: false, message: "Microphone access is off." });
  });

  it("hides the phone's own Stop bar only while the page shows a Stop", () => {
    const capture = fakeCapture();
    capture.set({ active: take("w1") });
    const { bridge } = bridgeWith(capture);
    bridge.handle({ v: 1, type: "record", action: "show-stop", walkthroughId: "w1" });
    bridge.handle({ v: 1, type: "record", action: "show-stop", walkthroughId: "w1" });
    expect(capture.claims).toEqual(["rec-w1"]);
    bridge.handle({ v: 1, type: "record", action: "hide-stop", walkthroughId: "w1" });
    expect(capture.released).toHaveBeenCalledTimes(1);
  });

  it("sends the recorder's state again when the page loads", () => {
    const capture = fakeCapture();
    capture.set({ active: take("w1") });
    const { bridge, sent } = bridgeWith(capture);
    bridge.handle({ v: 1, type: "ready" });
    bridge.handle({ v: 1, type: "ready" });
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ type: "record-state", phase: "recording", walkthroughId: "w1" });
  });

  it("keeps the take when leaving the app ends it", async () => {
    const capture = fakeCapture();
    capture.set({ active: take("w1") });
    capture.handleAppStateChange = vi.fn(async () => ({
      ok: true as const,
      capture: { recordingId: "rec-w1", localPath: "/x.m4a" },
      durationMs: 3000,
      levelSamples: [],
      ownerId: "u1",
      walkthroughId: "w1",
    }));
    const { bridge, afterKeep, sent } = bridgeWith(capture);
    await bridge.appStateChanged("background");
    expect(afterKeep).toHaveBeenCalledTimes(1);
    expect(sent.at(-1)).toMatchObject({ type: "record-result", ok: true, message: null });
    // A paused take says why it ended.
    capture.set({ active: { ...take("w1"), pausedAtMs: 4000 } });
    await bridge.appStateChanged("background");
    expect(sent.at(-1)).toMatchObject({ type: "record-result", ok: true, message: expect.stringContaining("paused when you left") });
  });
});

describe("recordStateOf", () => {
  it("names the walk being started", () => {
    expect(recordStateOf({ active: null, starting: true, stopping: false, stopShownFor: [] }, "w9")).toEqual({
      v: 1,
      type: "record-state",
      phase: "starting",
      walkthroughId: "w9",
      startedAtMs: null,
      canPause: false,
      pausedAtMs: null,
      pausedMs: 0,
    });
  });
});
