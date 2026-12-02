export type RecordingPermissionStatus =
  | "granted"
  | "denied"
  | "never_ask_again";

type RecordingStartupDependencies = {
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
  prepareRecorder: () => Promise<void>;
  startRecorder: () => void | Promise<void>;
};

export type RecordingStartupResult =
  | {
      ok: true;
      backgroundRecording: boolean;
      notice: string | null;
    }
  | {
      ok: false;
      alert: string;
    };

export type RecordingStartExecution<T> =
  | { executed: false }
  | { executed: true; result: T };

export async function runRecordingStartOnce<T>(
  startInFlight: { current: boolean },
  start: () => Promise<T>,
  onPendingChange: (pending: boolean) => void,
): Promise<RecordingStartExecution<T>> {
  if (startInFlight.current) {
    return { executed: false };
  }

  startInFlight.current = true;
  onPendingChange(true);
  try {
    return { executed: true, result: await start() };
  } finally {
    startInFlight.current = false;
    onPendingChange(false);
  }
}

/**
 * Stop takes the same one-at-a-time guard as Start: a second tap while the
 * first stop is still keeping the take does nothing (#602).
 */
export const runRecordingStopOnce = runRecordingStartOnce;

const RECORDING_START_FAILED_ALERT =
  "Recording could not start. Check microphone access and try again.";

export async function startMasterAudioRecording(
  dependencies: RecordingStartupDependencies,
): Promise<RecordingStartupResult> {
  let microphonePermission: { granted: boolean; canAskAgain?: boolean };
  try {
    microphonePermission =
      await dependencies.requestMicrophonePermission();
  } catch {
    return {
      ok: false,
      alert: "Microphone access could not be checked. Try again.",
    };
  }
  if (!microphonePermission.granted) {
    return {
      ok: false,
      alert:
        microphonePermission.canAskAgain === false
          ? "Microphone access is blocked. Enable it in system settings to record this walkthrough."
          : "Microphone access is required to record this walkthrough.",
    };
  }
  const androidApiLevel = Number(dependencies.androidApiLevel);
  const requiresNotificationPermission =
    dependencies.platform === "android" &&
    (!Number.isFinite(androidApiLevel) || androidApiLevel >= 33);
  let notificationPermission:
    | RecordingPermissionStatus
    | "foreground_only"
    | "unavailable" = "granted";
  if (requiresNotificationPermission) {
    try {
      const useBackgroundRecording =
        await dependencies.chooseBackgroundRecording();
      if (useBackgroundRecording) {
        notificationPermission =
          await dependencies.requestNotificationPermission();
      } else {
        notificationPermission = "foreground_only";
      }
    } catch {
      notificationPermission = "unavailable";
    }
  }
  const backgroundRecording = notificationPermission === "granted";
  try {
    await dependencies.configureAudioMode({
      allowsBackgroundRecording: backgroundRecording,
    });
    await dependencies.prepareRecorder();
    await dependencies.startRecorder();
  } catch {
    return {
      ok: false,
      alert: RECORDING_START_FAILED_ALERT,
    };
  }

  return {
    ok: true,
    backgroundRecording,
    notice: backgroundRecording
      ? null
      : notificationPermission === "never_ask_again"
        ? "Notifications are blocked. Keep Walkthrough open while recording, or enable notifications in system settings for background recording."
        : notificationPermission === "denied" ||
            notificationPermission === "foreground_only"
          ? "Background recording is off. Keep Walkthrough open until you stop recording."
          : "Background recording could not be enabled. Keep Walkthrough open until you stop recording.",
  };
}
