import { createUuid } from "@/lib/ids";
import { resolveRecordedDurationMs, measureAudioFileDurationMs } from "./audioFileDuration";
import {
  runRecordingStartOnce,
  runRecordingStopOnce,
  startMasterAudioRecording,
  type RecordingPermissionStatus,
  type RecordingStartupResult,
} from "./audioRecordingStartup";
import {
  clearActiveRecordingId,
  journalProvisionalMasterAudioCapture,
  markActiveRecordingId,
  persistMasterAudioCapture,
} from "./masterAudioCapture";

export type ActiveRecordingRecorder = {
  uri: string | null;
  prepareToRecordAsync: () => Promise<void>;
  record: () => void | Promise<void>;
  stop: () => Promise<void>;
  getStatus: () => {
    durationMillis: number;
    isRecording?: boolean;
    metering?: number;
  };
};

export type ActiveRecordingSession = {
  recordingId: string;
  ownerId: string;
  walkthroughId: string;
  startedAtMs: number;
  allowsBackgroundRecording: boolean;
  notice: string | null;
  levelSamples: { atMs: number; level: number }[];
  recorder: ActiveRecordingRecorder;
};

export type ActiveAudioCaptureSnapshot = {
  active: ActiveRecordingSession | null;
  starting: boolean;
  stopping: boolean;
};

export type StopAndKeepResult =
  | {
      ok: true;
      capture: { recordingId: string; localPath: string };
      durationMs: number;
      levelSamples: { atMs: number; level: number }[];
      ownerId: string;
      walkthroughId: string;
    }
  | {
      ok: false;
      reason: "idle" | "missing_uri" | "persist_failed";
      alert?: string;
      error?: unknown;
      ownerId?: string;
      walkthroughId?: string;
    };

export type StartActiveRecordingInput = {
  ownerId: string;
  walkthroughId: string;
  platform: "android" | "ios";
  androidApiLevel: number | string;
  requestMicrophonePermission: () => Promise<{
    granted: boolean;
    canAskAgain?: boolean;
  }>;
  chooseBackgroundRecording: () => Promise<boolean>;
  requestNotificationPermission: () => Promise<RecordingPermissionStatus>;
  configureAudioMode: (mode: {
    allowsBackgroundRecording: boolean;
  }) => Promise<void>;
  recorder?: ActiveRecordingRecorder;
};

type ActiveAudioCaptureDeps = {
  createUuid: () => string;
  now: () => number;
  measureAudioFileDurationMs: (uri: string) => Promise<number | null>;
  journalProvisionalMasterAudioCapture: typeof journalProvisionalMasterAudioCapture;
  persistMasterAudioCapture: typeof persistMasterAudioCapture;
  markActiveRecordingId: (recordingId: string) => void;
  clearActiveRecordingId: (recordingId: string) => void;
};

const defaultDeps: ActiveAudioCaptureDeps = {
  createUuid,
  now: Date.now,
  measureAudioFileDurationMs,
  journalProvisionalMasterAudioCapture,
  persistMasterAudioCapture,
  markActiveRecordingId,
  clearActiveRecordingId,
};

export function createActiveAudioCaptureController(
  deps: ActiveAudioCaptureDeps = defaultDeps,
) {
  let active: ActiveRecordingSession | null = null;
  let starting = false;
  let stopping = false;
  let registeredRecorder: ActiveRecordingRecorder | null = null;
  let stopInFlightPromise: Promise<StopAndKeepResult> | null = null;
  const startInFlightRef = { current: false };
  const stopInFlightRef = { current: false };
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const getSnapshot = (): ActiveAudioCaptureSnapshot => ({
    active,
    starting,
    stopping,
  });

  const journalProvisional = async (
    session: ActiveRecordingSession,
    durationMs: number,
  ) => {
    const uri = session.recorder.uri;
    if (!uri) return;
    try {
      await deps.journalProvisionalMasterAudioCapture({
        recordingId: session.recordingId,
        ownerId: session.ownerId,
        walkthroughId: session.walkthroughId,
        sourceUri: uri,
        durationMs,
        startedAt: new Date(session.startedAtMs).toISOString(),
        endedAt: new Date(deps.now()).toISOString(),
      });
    } catch {
      // Non-fatal while recording; Stop will still journal before copying.
    }
  };

  const start = async (
    input: StartActiveRecordingInput,
  ): Promise<
    | { executed: false }
    | { executed: true; result: RecordingStartupResult; recordingId?: string }
  > => {
    if (active) {
      return { executed: false };
    }
    const recorder = input.recorder ?? registeredRecorder;
    if (!recorder) {
      return {
        executed: true,
        result: {
          ok: false,
          alert:
            "Recording could not start. Check microphone access and try again.",
        },
      };
    }

    const started = await runRecordingStartOnce(
      startInFlightRef,
      async () => {
        const result = await startMasterAudioRecording({
          platform: input.platform,
          androidApiLevel: input.androidApiLevel,
          requestMicrophonePermission: input.requestMicrophonePermission,
          chooseBackgroundRecording: input.chooseBackgroundRecording,
          requestNotificationPermission: input.requestNotificationPermission,
          configureAudioMode: input.configureAudioMode,
          prepareRecorder: () => recorder.prepareToRecordAsync(),
          startRecorder: () => recorder.record(),
        });
        if (!result.ok) {
          return { result };
        }

        const recordingId = deps.createUuid();
        const startedAtMs = deps.now();
        const session: ActiveRecordingSession = {
          recordingId,
          ownerId: input.ownerId,
          walkthroughId: input.walkthroughId,
          startedAtMs,
          allowsBackgroundRecording: result.backgroundRecording,
          notice: result.notice,
          levelSamples: [],
          recorder,
        };
        deps.markActiveRecordingId(recordingId);
        active = session;
        emit();
        await journalProvisional(session, 0);
        return { result, recordingId };
      },
      (pending) => {
        starting = pending;
        emit();
      },
    );

    if (!started.executed) {
      return { executed: false };
    }
    return {
      executed: true,
      result: started.result.result,
      recordingId: started.result.recordingId,
    };
  };

  const stopAndKeep = async (): Promise<
    { executed: false } | { executed: true; result: StopAndKeepResult }
  > => {
    let resolveStopPromise!: (value: StopAndKeepResult) => void;
    const executed = await runRecordingStopOnce(
      stopInFlightRef,
      async (): Promise<StopAndKeepResult> => {
        const current = active;
        if (!current) {
          return { ok: false, reason: "idle" };
        }

        stopInFlightPromise = new Promise<StopAndKeepResult>((resolve) => {
          resolveStopPromise = resolve;
        });

        let outcome: StopAndKeepResult;
        try {
          const statusBeforeStop = current.recorder.getStatus();
          await current.recorder.stop();
          const uri = current.recorder.uri;
          const statusAfterStop = current.recorder.getStatus();
          const endedAtMs = deps.now();

          active = null;
          emit();

          if (!uri) {
            outcome = {
              ok: false,
              reason: "missing_uri",
              alert: "The recorder did not produce a master audio file.",
              ownerId: current.ownerId,
              walkthroughId: current.walkthroughId,
            };
          } else {
            const recorderDurationMs = Math.max(
              statusBeforeStop.durationMillis ?? 0,
              statusAfterStop.durationMillis ?? 0,
            );
            const measuredFileDurationMs =
              recorderDurationMs > 0
                ? null
                : await deps.measureAudioFileDurationMs(uri);
            const durationMs = resolveRecordedDurationMs({
              recorderDurationMs,
              measuredFileDurationMs,
            });

            try {
              const capture = await deps.persistMasterAudioCapture({
                recordingId: current.recordingId,
                ownerId: current.ownerId,
                walkthroughId: current.walkthroughId,
                sourceUri: uri,
                durationMs,
                startedAt: new Date(current.startedAtMs).toISOString(),
                endedAt: new Date(endedAtMs).toISOString(),
              });
              outcome = {
                ok: true,
                capture,
                durationMs,
                levelSamples: current.levelSamples,
                ownerId: current.ownerId,
                walkthroughId: current.walkthroughId,
              };
            } catch (error) {
              outcome = {
                ok: false,
                reason: "persist_failed",
                error,
                ownerId: current.ownerId,
                walkthroughId: current.walkthroughId,
              };
            }
          }
        } finally {
          deps.clearActiveRecordingId(current.recordingId);
          stopInFlightPromise = null;
        }
        resolveStopPromise(outcome);
        return outcome;
      },
      (pending) => {
        stopping = pending;
        emit();
      },
    );

    if (!executed.executed) {
      return { executed: false };
    }
    return { executed: true, result: executed.result };
  };

  const stopAndKeepIfRecording = async (): Promise<StopAndKeepResult | null> => {
    if (stopInFlightPromise) {
      return stopInFlightPromise;
    }
    if (!active) {
      return null;
    }
    const stopped = await stopAndKeep();
    if (!stopped.executed) {
      return stopInFlightPromise ? stopInFlightPromise : null;
    }
    return stopped.result;
  };

  const handleBack = async (onClose: () => void): Promise<StopAndKeepResult | null> => {
    const result = await stopAndKeepIfRecording();
    onClose();
    return result;
  };

  const handleAppStateChange = async (
    nextState: string,
  ): Promise<StopAndKeepResult | null> => {
    const current = active;
    if (!current) return null;

    const status = current.recorder.getStatus();
    if (nextState === "background" || nextState === "inactive") {
      if (!current.allowsBackgroundRecording || status.isRecording === false) {
        return stopAndKeepIfRecording();
      }
      await journalProvisional(
        current,
        Math.max(0, Math.round(status.durationMillis ?? 0)),
      );
      return null;
    }
    if (nextState === "active" && status.isRecording === false) {
      return stopAndKeepIfRecording();
    }
    return null;
  };

  return {
    setRecorder(recorder: ActiveRecordingRecorder | null) {
      registeredRecorder = recorder;
    },
    getSnapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    recordMeteringSample(sample: { atMs: number; level: number }) {
      active?.levelSamples.push(sample);
    },
    start,
    stopAndKeep,
    stopAndKeepIfRecording,
    handleBack,
    handleAppStateChange,
  };
}

export const activeAudioCapture = createActiveAudioCaptureController();
