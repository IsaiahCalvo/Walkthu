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
  /** record() goes on from a pause, into the same file. */
  pause?: () => void | Promise<void>;
  stop: () => Promise<void>;
  getStatus: () => {
    durationMillis: number;
    isRecording?: boolean;
    canRecord?: boolean;
    mediaServicesDidReset?: boolean;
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
  /** When the pause the take is in now began; null while it records. */
  pausedAtMs: number | null;
  /** How long its earlier pauses lasted, all together. */
  pausedMs: number;
  /**
   * An iPhone puts an app to sleep that is in the background and not
   * recording, and may then end it, which would lose the whole take.
   */
  endsIfLeftPaused: boolean;
};

export type ActiveAudioCaptureSnapshot = {
  active: ActiveRecordingSession | null;
  starting: boolean;
  stopping: boolean;
  /** Recording ids that a mounted screen currently shows its own Stop for. */
  stopShownFor: readonly string[];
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
      reason: "idle" | "missing_uri" | "stop_failed" | "persist_failed";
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

const START_CANCELLED = new Error("Recording startup cancelled");

export function createActiveAudioCaptureController(
  deps: ActiveAudioCaptureDeps = defaultDeps,
) {
  let active: ActiveRecordingSession | null = null;
  let starting = false;
  let stopping = false;
  let registeredRecorder: ActiveRecordingRecorder | null = null;
  let startInFlight: { cancelled: boolean; promise: Promise<void> } | null = null;
  let stopInFlightPromise: Promise<StopAndKeepResult> | null = null;
  const startInFlightRef = { current: false };
  const stopInFlightRef = { current: false };
  const listeners = new Set<() => void>();
  const stopClaims = new Map<string, number>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const getSnapshot = (): ActiveAudioCaptureSnapshot => ({
    active,
    starting,
    stopping,
    stopShownFor: [...stopClaims.keys()],
  });

  const journalProvisional = async (
    session: ActiveRecordingSession,
    durationMs: number,
  ) => {
    if (active !== session || stopping) return;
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
        canCommit: () => active === session && !stopping,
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
      async (): Promise<
        | { cancelled: true }
        | { cancelled: false; result: RecordingStartupResult; recordingId?: string }
      > => {
        let resolveStartFlight!: () => void;
        const flight = {
          cancelled: false,
          promise: new Promise<void>((resolve) => {
            resolveStartFlight = resolve;
          }),
        };
        startInFlight = flight;
        let recorderPrepared = false;
        let recorderStarted = false;
        // Android keeps a prepared MediaRecorder until stop() releases it, and
        // the next prepare on the same recorder throws "already prepared".
        const releasePreparedRecorder = async () => {
          if (!recorderPrepared) return;
          recorderPrepared = false;
          try {
            await recorder.stop();
          } catch {
            // Android stop() on a prepared-but-idle recorder still releases it.
          }
        };

        try {
          const result = await startMasterAudioRecording({
            platform: input.platform,
            androidApiLevel: input.androidApiLevel,
            requestMicrophonePermission: input.requestMicrophonePermission,
            chooseBackgroundRecording: input.chooseBackgroundRecording,
            requestNotificationPermission: input.requestNotificationPermission,
            configureAudioMode: async (mode) => {
              if (flight.cancelled) throw START_CANCELLED;
              await input.configureAudioMode(mode);
            },
            prepareRecorder: async () => {
              if (flight.cancelled) throw START_CANCELLED;
              await recorder.prepareToRecordAsync();
              recorderPrepared = true;
            },
            startRecorder: async () => {
              if (flight.cancelled) throw START_CANCELLED;
              recorderStarted = true;
              await recorder.record();
            },
            releaseRecorder: async () => {
              recorderStarted = false;
              await releasePreparedRecorder();
            },
          });
          if (flight.cancelled && !recorderStarted) {
            await releasePreparedRecorder();
            return { cancelled: true };
          }
          if (!result.ok) {
            if (!recorderStarted || !isRecorderLive(recorder)) {
              await releasePreparedRecorder();
            }
            return { cancelled: false, result };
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
            pausedAtMs: null,
            pausedMs: 0,
            endsIfLeftPaused: input.platform === "ios",
          };
          deps.markActiveRecordingId(recordingId);
          active = session;
          emit();
          if (!flight.cancelled) {
            await journalProvisional(session, 0);
          }
          return { cancelled: false, result, recordingId };
        } finally {
          if (startInFlight === flight) {
            startInFlight = null;
          }
          resolveStartFlight();
        }
      },
      (pending) => {
        starting = pending;
        emit();
      },
    );

    if (!started.executed || started.result.cancelled) {
      return { executed: false };
    }
    return {
      executed: true,
      result: started.result.result,
      recordingId: started.result.recordingId,
    };
  };

  /** True once the take is paused; false when it could not be. */
  const pause = async (): Promise<boolean> => {
    const take = active;
    if (!take?.recorder.pause || stopping) return false;
    if (take.pausedAtMs !== null) return true;
    await take.recorder.pause();
    if (active !== take || take.recorder.getStatus().isRecording === true) return false;
    take.pausedAtMs = deps.now();
    emit();
    await journalProvisional(take, Math.max(0, Math.round(take.recorder.getStatus().durationMillis ?? 0)));
    return true;
  };

  /** True once the take records again; it stays paused when it can't (a phone call). */
  const resume = async (): Promise<boolean> => {
    const take = active;
    if (!take || stopping) return false;
    if (take.pausedAtMs === null) return true;
    await take.recorder.record();
    if (active !== take || take.recorder.getStatus().isRecording === false) return false;
    take.pausedMs += Math.max(0, deps.now() - take.pausedAtMs);
    take.pausedAtMs = null;
    emit();
    return true;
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

        let outcome: StopAndKeepResult = {
          ok: false,
          reason: "stop_failed",
          alert: "Recording could not be stopped. Try tapping Stop again.",
          ownerId: current.ownerId,
          walkthroughId: current.walkthroughId,
        };
        let captureStopped = false;
        let stopFailed = false;

        try {
          // A status read that throws must never keep Stop from reaching the
          // recorder (#903): the duration can come from after the stop.
          let statusBeforeStop: { durationMillis?: number } = {};
          try {
            statusBeforeStop = current.recorder.getStatus();
          } catch {
            statusBeforeStop = {};
          }
          try {
            await current.recorder.stop();
            captureStopped = true;
          } catch (error) {
            stopFailed = true;
            let stillRecording = true;
            try {
              stillRecording = current.recorder.getStatus().isRecording !== false;
            } catch {
              stillRecording = true;
            }
            captureStopped = !stillRecording;
            outcome = {
              ok: false,
              reason: "stop_failed",
              alert: "Recording could not be stopped. Try tapping Stop again.",
              error,
              ownerId: current.ownerId,
              walkthroughId: current.walkthroughId,
            };
          }

          // A Stop that rejects after the recording has ended still leaves the
          // only copy in the recorder's cache file, so keep it like a clean stop.
          if (captureStopped) {
            // The recorder has confirmed the take ended. A later status read
            // that throws must not lose it: fall back to what is known.
            let uri: string | null = null;
            let uriReadFailed = false;
            try {
              uri = current.recorder.uri;
            } catch {
              uri = null;
              uriReadFailed = true;
            }
            let statusAfterStop: { durationMillis?: number } = {};
            try {
              statusAfterStop = current.recorder.getStatus();
            } catch {
              statusAfterStop = {};
            }
            const endedAtMs = deps.now();

            active = null;
            emit();

            if (!uri) {
              outcome = {
                ok: false,
                reason: "missing_uri",
                // The file may still be in the recorder's cache; the
                // provisional record lets the next sync save it.
                alert: stopFailed || uriReadFailed
                  ? "Recording stopped, but the audio file could not be found. Walkthru will look for it again next time it opens."
                  : "The recorder did not produce a master audio file.",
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
          }
        } catch (error) {
          if (!captureStopped) {
            let stillRecording = true;
            try {
              stillRecording = current.recorder.getStatus().isRecording !== false;
            } catch {
              stillRecording = true;
            }
            captureStopped = !stillRecording;
          }
          if (captureStopped && active === current) {
            active = null;
            emit();
          }
          outcome = {
            ok: false,
            reason: captureStopped ? "persist_failed" : "stop_failed",
            error,
            ownerId: current.ownerId,
            walkthroughId: current.walkthroughId,
          };
        } finally {
          if (captureStopped) {
            deps.clearActiveRecordingId(current.recordingId);
          }
          stopInFlightPromise = null;
          resolveStopPromise(outcome);
        }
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
    if (startInFlight) {
      const pendingStart = startInFlight;
      pendingStart.cancelled = true;
      await pendingStart.promise;
    }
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

  // On sign-out or an account change the screen that owns Stop unmounts, so
  // try once more before handing the take to the app-wide Stop bar.
  const endTakeForPrincipalChange = async (): Promise<{
    result: StopAndKeepResult | null;
    stillLive: boolean;
  }> => {
    let result = await stopAndKeepIfRecording();
    if (active && result && !result.ok && result.reason === "stop_failed") {
      const retried = await stopAndKeep();
      if (retried.executed) result = retried.result;
    }
    return { result, stillLive: active !== null };
  };

  const handleBack = async (onClose: () => void): Promise<StopAndKeepResult | null> => {
    const result = await stopAndKeepIfRecording();
    if (!active) {
      onClose();
    }
    return result;
  };

  const handleAppStateChange = async (
    nextState: string,
  ): Promise<StopAndKeepResult | null> => {
    const current = active;
    if (!current) return null;

    const status = current.recorder.getStatus();
    const isPermanentlyStopped =
      status.mediaServicesDidReset === true || status.canRecord === false;
    if (nextState === "background" || nextState === "inactive") {
      const leftPaused =
        nextState === "background" && current.pausedAtMs !== null && current.endsIfLeftPaused;
      if (!current.allowsBackgroundRecording || isPermanentlyStopped || leftPaused) {
        return stopAndKeepIfRecording();
      }
      await journalProvisional(
        current,
        Math.max(0, Math.round(status.durationMillis ?? 0)),
      );
      return null;
    }
    if (nextState === "active" && status.isRecording === false) {
      const lostWithoutPauseSupport =
        status.canRecord === undefined && (status.durationMillis ?? 0) <= 0;
      if (isPermanentlyStopped || lostWithoutPauseSupport) {
        return stopAndKeepIfRecording();
      }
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
    /**
     * A screen that shows its own Stop for this take claims it while that
     * Stop is on screen; any take nobody claims gets the app-wide Stop bar.
     */
    claimStopControl(recordingId: string) {
      stopClaims.set(recordingId, (stopClaims.get(recordingId) ?? 0) + 1);
      emit();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const left = (stopClaims.get(recordingId) ?? 1) - 1;
        if (left <= 0) stopClaims.delete(recordingId);
        else stopClaims.set(recordingId, left);
        emit();
      };
    },
    recordMeteringSample(sample: { atMs: number; level: number }) {
      active?.levelSamples.push(sample);
    },
    start,
    pause,
    resume,
    stopAndKeep,
    stopAndKeepIfRecording,
    handleBack,
    handleAppStateChange,
    endTakeForPrincipalChange,
  };
}

function isRecorderLive(recorder: ActiveRecordingRecorder): boolean {
  try {
    return recorder.getStatus().isRecording === true;
  } catch {
    return false;
  }
}

/**
 * The take that is still recording while no screen shows a Stop for it
 * (its owner signed out, another walk or the camera is open).
 */
export function orphanedActiveTake(
  snapshot: ActiveAudioCaptureSnapshot,
): ActiveRecordingSession | null {
  const take = snapshot.active;
  if (!take) return null;
  return snapshot.stopShownFor.includes(take.recordingId) ? null : take;
}

export const activeAudioCapture = createActiveAudioCaptureController();
