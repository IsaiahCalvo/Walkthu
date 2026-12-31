// KAL-966 phase B: the phone records for Walkthru's web screens. The page's
// Start, Pause, Resume and Stop arrive as "record" messages; the phone's own recorder
// (activeAudioCapture) takes them, so a take keeps going with the screen
// off and is kept and uploaded the way the native plan always did. The page
// hears back by "record-state" on every change and "record-result" once a
// Start or a Stop has an outcome (packages/shared phone-web-shell.ts).

import type {
  NativeRecordingPhase,
  RecordCommand,
  ShellToWebMessage,
  WebToShellMessage,
} from "@walkthrough/shared";
import type {
  ActiveAudioCaptureSnapshot,
  StartActiveRecordingInput,
  StopAndKeepResult,
} from "@/features/capture/activeAudioCapture";
import type { RecordingStartupResult } from "@/features/capture/audioRecordingStartup";

type KeptTake = Extract<StopAndKeepResult, { ok: true }>;
type FailedStop = Extract<StopAndKeepResult, { ok: false }>;

/** The parts of activeAudioCapture the bridge uses. */
export type WebShellCapture = {
  getSnapshot(): ActiveAudioCaptureSnapshot;
  subscribe(listener: () => void): () => void;
  claimStopControl(recordingId: string): () => void;
  start(input: StartActiveRecordingInput): Promise<
    | { executed: false }
    | { executed: true; result: RecordingStartupResult; recordingId?: string }
  >;
  pause(): Promise<boolean>;
  resume(): Promise<boolean>;
  stopAndKeep(): Promise<{ executed: false } | { executed: true; result: StopAndKeepResult }>;
  handleAppStateChange(nextState: string): Promise<StopAndKeepResult | null>;
};

export type WebShellRecordingDeps = {
  capture: WebShellCapture;
  /** Everything Start needs but the walk (permissions, audio mode). */
  startInput(walkthroughId: string): StartActiveRecordingInput;
  /** A kept take goes to the outbox and uploads (syncOutbox). */
  afterKeep(take: KeptTake): void;
  /** The words for a take that stopped but could not be kept. */
  persistFailureText(error: unknown): string;
  send(message: ShellToWebMessage): void;
};

/** The page's button says End recording. */
const STOP_FAILED = "The recording could not be ended. Try End recording again.";
const ENDED_WHILE_PAUSED =
  "The recording was paused when you left Walkthru, so it ended and is saved. Press Record to start another.";

export function recordStateOf(
  snapshot: ActiveAudioCaptureSnapshot,
  startingFor: string | null,
): Extract<ShellToWebMessage, { type: "record-state" }> {
  const take = snapshot.active;
  const phase: NativeRecordingPhase = snapshot.stopping && take
    ? "stopping"
    : take
      ? "recording"
      : snapshot.starting || startingFor !== null
        ? "starting"
        : "idle";
  return {
    v: 1,
    type: "record-state",
    phase,
    walkthroughId: take?.walkthroughId ?? (phase === "starting" ? startingFor : null),
    startedAtMs: take ? take.startedAtMs : null,
    canPause: Boolean(take?.recorder.pause),
    pausedAtMs: take ? take.pausedAtMs : null,
    pausedMs: take ? take.pausedMs : 0,
  };
}

export function stopFailureText(
  outcome: FailedStop,
  persistFailureText: (error: unknown) => string,
): string | null {
  switch (outcome.reason) {
    case "idle":
      return null;
    case "missing_uri":
      return outcome.alert ?? "The recorder did not produce a master audio file.";
    case "stop_failed":
      return STOP_FAILED;
    case "persist_failed":
      return persistFailureText(outcome.error);
  }
}

export function createWebShellRecordingBridge(deps: WebShellRecordingDeps) {
  const { capture, send } = deps;
  let startingFor: string | null = null;
  let lastState = "";
  // The page shows a Stop for these walks' takes; native's own bar stays away.
  const shownStops = new Map<string, () => void>();

  const sendState = (force = false) => {
    const state = recordStateOf(capture.getSnapshot(), startingFor);
    const key = JSON.stringify(state);
    if (!force && key === lastState) return;
    lastState = key;
    send(state);
  };

  const result = (
    action: RecordCommand,
    walkthroughId: string,
    ok: boolean,
    message: string | null,
  ) => send({ v: 1, type: "record-result", action, walkthroughId, ok, message });

  const releaseStop = (walkthroughId: string) => {
    shownStops.get(walkthroughId)?.();
    shownStops.delete(walkthroughId);
  };

  const claimShownStop = (walkthroughId: string) => {
    if (shownStops.has(walkthroughId)) return;
    const take = capture.getSnapshot().active;
    if (!take || take.walkthroughId !== walkthroughId) return;
    shownStops.set(walkthroughId, capture.claimStopControl(take.recordingId));
  };

  const kept = (
    action: RecordCommand,
    walkthroughId: string,
    outcome: StopAndKeepResult,
    message: string | null = null,
  ) => {
    if (outcome.ok) {
      releaseStop(outcome.walkthroughId);
      deps.afterKeep(outcome);
      result(action, walkthroughId, true, message);
      return;
    }
    const text = stopFailureText(outcome, deps.persistFailureText);
    if (text) result(action, walkthroughId, false, text);
  };

  const start = async (walkthroughId: string) => {
    if (capture.getSnapshot().active) {
      result("start", walkthroughId, false, "A recording is already on. End it first.");
      return;
    }
    startingFor = walkthroughId;
    sendState();
    try {
      const started = await capture.start(deps.startInput(walkthroughId));
      if (!started.executed) return;
      if (!started.result.ok) {
        result("start", walkthroughId, false, started.result.alert);
        return;
      }
      result("start", walkthroughId, true, started.result.notice);
    } catch {
      result("start", walkthroughId, false, "Recording could not start. Check microphone access and try again.");
    } finally {
      startingFor = null;
      sendState();
    }
  };

  const setPaused = async (action: "pause" | "resume", walkthroughId: string) => {
    if (capture.getSnapshot().active?.walkthroughId !== walkthroughId) return;
    const done = await capture[action]().catch(() => false);
    if (done) return;
    // The take can have ended meanwhile; the page then already knows.
    if (!capture.getSnapshot().active) return;
    result(
      action,
      walkthroughId,
      false,
      action === "pause"
        ? "The recording could not be paused. It is still on."
        : "The recording could not go on. Try Resume again.",
    );
  };

  const stop = async (walkthroughId: string) => {
    try {
      const stopped = await capture.stopAndKeep();
      if (!stopped.executed) return;
      kept("stop", walkthroughId, stopped.result);
    } catch {
      result("stop", walkthroughId, false, STOP_FAILED);
    }
  };

  const unsubscribe = capture.subscribe(() => {
    const take = capture.getSnapshot().active;
    for (const walk of [...shownStops.keys()]) {
      if (take?.walkthroughId !== walk) releaseStop(walk);
    }
    sendState();
  });

  return {
    /** Handles a "record" message from the page; other messages are not its own. */
    handle(message: WebToShellMessage): boolean {
      if (message.type === "ready") {
        sendState(true);
        return false;
      }
      if (message.type !== "record") return false;
      const walk = message.walkthroughId;
      if (message.action === "start") void start(walk);
      else if (message.action === "stop") void stop(walk);
      else if (message.action === "pause" || message.action === "resume") void setPaused(message.action, walk);
      else if (message.action === "show-stop") claimShownStop(walk);
      else releaseStop(walk);
      return true;
    },
    /** AppState changes: a take with no background leave is kept on leaving. */
    async appStateChanged(nextState: string) {
      const take = capture.getSnapshot().active;
      if (!take) return;
      const wasPaused = take.pausedAtMs !== null;
      try {
        const outcome = await capture.handleAppStateChange(nextState);
        if (outcome) kept("stop", take.walkthroughId, outcome, wasPaused ? ENDED_WHILE_PAUSED : null);
      } catch {
        // The app-wide bar still offers Stop.
      }
    },
    dispose() {
      unsubscribe();
      for (const walk of [...shownStops.keys()]) releaseStop(walk);
    },
  };
}
