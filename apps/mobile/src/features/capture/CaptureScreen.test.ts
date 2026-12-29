import { describe, expect, it } from "vitest";
import {
  runRecordingStartOnce,
  startMasterAudioRecording,
} from "./audioRecordingStartup";

const chooseBackgroundRecording = async () => true;

describe("master audio recording startup", () => {
  it("runs only one permission and recorder flow when start is invoked twice rapidly", async () => {
    let resolvePermission!: (value: { granted: boolean }) => void;
    const permission = new Promise<{ granted: boolean }>((resolve) => {
      resolvePermission = resolve;
    });
    const startInFlight = { current: false };
    const pendingStates: boolean[] = [];
    let microphoneRequests = 0;
    let backgroundChoices = 0;
    let recorderStarts = 0;

    const start = () =>
      runRecordingStartOnce(
        startInFlight,
        () =>
          startMasterAudioRecording({
            platform: "android",
            androidApiLevel: 35,
            requestMicrophonePermission: () => {
              microphoneRequests += 1;
              return permission;
            },
            chooseBackgroundRecording: async () => {
              backgroundChoices += 1;
              return true;
            },
            requestNotificationPermission: async () => "granted",
            configureAudioMode: async () => {},
            prepareRecorder: async () => {},
            startRecorder: () => {
              recorderStarts += 1;
            },
          }),
        (pending) => pendingStates.push(pending),
      );

    const first = start();
    const second = start();

    expect(microphoneRequests).toBe(1);
    expect(backgroundChoices).toBe(0);
    expect(startInFlight.current).toBe(true);
    expect(pendingStates).toEqual([true]);
    await expect(second).resolves.toEqual({ executed: false });

    resolvePermission({ granted: true });
    await expect(first).resolves.toEqual({
      executed: true,
      result: {
        ok: true,
        backgroundRecording: true,
        notice: null,
      },
    });
    expect(recorderStarts).toBe(1);
    expect(backgroundChoices).toBe(1);
    expect(startInFlight.current).toBe(false);
    expect(pendingStates).toEqual([true, false]);
  });

  it("starts background recording on Android 13 when notification access is granted", async () => {
    let configuredBackgroundRecording: boolean | null = null;
    let notificationRequests = 0;
    let prepared = false;
    let started = false;

    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 33,
      requestMicrophonePermission: async () => ({
        granted: true,
        canAskAgain: true,
      }),
      chooseBackgroundRecording: async () => true,
      requestNotificationPermission: async () => {
        notificationRequests += 1;
        return "granted";
      },
      configureAudioMode: async ({ allowsBackgroundRecording }) => {
        configuredBackgroundRecording = allowsBackgroundRecording;
      },
      prepareRecorder: async () => {
        prepared = true;
      },
      startRecorder: () => {
        started = true;
      },
    });

    expect(result).toEqual({
      ok: true,
      backgroundRecording: true,
      notice: null,
    });
    expect(configuredBackgroundRecording).toBe(true);
    expect(notificationRequests).toBe(1);
    expect(prepared).toBe(true);
    expect(started).toBe(true);
  });

  it("keeps recording foreground-only without opening the native notification prompt", async () => {
    let notificationRequests = 0;
    let configuredBackgroundRecording: boolean | null = null;

    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 33,
      requestMicrophonePermission: async () => ({ granted: true }),
      chooseBackgroundRecording: async () => false,
      requestNotificationPermission: async () => {
        notificationRequests += 1;
        return "granted";
      },
      configureAudioMode: async ({ allowsBackgroundRecording }) => {
        configuredBackgroundRecording = allowsBackgroundRecording;
      },
      prepareRecorder: async () => {},
      startRecorder: () => {},
    });

    expect(result).toEqual({
      ok: true,
      backgroundRecording: false,
      notice:
        "Background recording is off. Keep Walkthru open until you stop recording.",
    });
    expect(notificationRequests).toBe(0);
    expect(configuredBackgroundRecording).toBe(false);
  });

  it("continues safely in the foreground when Android notification access is denied", async () => {
    let configuredBackgroundRecording: boolean | null = null;
    let started = false;

    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 33,
      requestMicrophonePermission: async () => ({ granted: true }),
      chooseBackgroundRecording,
      requestNotificationPermission: async () => "denied",
      configureAudioMode: async ({ allowsBackgroundRecording }) => {
        configuredBackgroundRecording = allowsBackgroundRecording;
      },
      prepareRecorder: async () => {},
      startRecorder: () => {
        started = true;
      },
    });

    expect(result).toEqual({
      ok: true,
      backgroundRecording: false,
      notice:
        "Background recording is off. Keep Walkthru open until you stop recording.",
    });
    expect(configuredBackgroundRecording).toBe(false);
    expect(started).toBe(true);
  });

  it("explains the settings fallback when Android notification access is blocked", async () => {
    let configuredBackgroundRecording: boolean | null = null;

    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 35,
      requestMicrophonePermission: async () => ({ granted: true }),
      chooseBackgroundRecording,
      requestNotificationPermission: async () => "never_ask_again",
      configureAudioMode: async ({ allowsBackgroundRecording }) => {
        configuredBackgroundRecording = allowsBackgroundRecording;
      },
      prepareRecorder: async () => {},
      startRecorder: () => {},
    });

    expect(result).toEqual({
      ok: true,
      backgroundRecording: false,
      notice:
        "Notifications are blocked. Keep Walkthru open while recording, or enable notifications in system settings for background recording.",
    });
    expect(configuredBackgroundRecording).toBe(false);
  });

  it.each([
    { platform: "android" as const, androidApiLevel: 32 },
    { platform: "ios" as const, androidApiLevel: 0 },
  ])(
    "does not request notification access on $platform API $androidApiLevel",
    async ({ platform, androidApiLevel }) => {
      let configuredBackgroundRecording: boolean | null = null;

      const result = await startMasterAudioRecording({
        platform,
        androidApiLevel,
        requestMicrophonePermission: async () => ({ granted: true }),
        chooseBackgroundRecording: async () => {
          throw new Error("recording mode should not be requested");
        },
        requestNotificationPermission: async () => {
          throw new Error("notification permission should not be requested");
        },
        configureAudioMode: async ({ allowsBackgroundRecording }) => {
          configuredBackgroundRecording = allowsBackgroundRecording;
        },
        prepareRecorder: async () => {},
        startRecorder: () => {},
      });

      expect(result).toEqual({
        ok: true,
        backgroundRecording: true,
        notice: null,
      });
      expect(configuredBackgroundRecording).toBe(true);
    },
  );

  it("stops safely when microphone access is denied", async () => {
    let touchedAudio = false;

    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 35,
      requestMicrophonePermission: async () => ({
        granted: false,
        canAskAgain: true,
      }),
      chooseBackgroundRecording,
      requestNotificationPermission: async () => {
        touchedAudio = true;
        return "granted";
      },
      configureAudioMode: async () => {
        touchedAudio = true;
      },
      prepareRecorder: async () => {
        touchedAudio = true;
      },
      startRecorder: () => {
        touchedAudio = true;
      },
    });

    expect(result).toEqual({
      ok: false,
      alert: "Microphone access is required to record this walkthrough.",
    });
    expect(touchedAudio).toBe(false);
  });

  it("explains how to recover when microphone access is blocked", async () => {
    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 35,
      requestMicrophonePermission: async () => ({
        granted: false,
        canAskAgain: false,
      }),
      chooseBackgroundRecording,
      requestNotificationPermission: async () => "granted",
      configureAudioMode: async () => {},
      prepareRecorder: async () => {},
      startRecorder: () => {},
    });

    expect(result).toEqual({
      ok: false,
      alert:
        "Microphone access is blocked. Enable it in system settings to record this walkthrough.",
    });
  });

  it("records with the app open when an Android phone refuses the background recorder", async () => {
    const steps: string[] = [];
    const refuse = (platform: "android" | "ios", failAlways = false) =>
      startMasterAudioRecording({
        platform,
        androidApiLevel: 36,
        requestMicrophonePermission: async () => ({ granted: true }),
        chooseBackgroundRecording,
        requestNotificationPermission: async () => "granted",
        configureAudioMode: async ({ allowsBackgroundRecording }) => {
          steps.push(allowsBackgroundRecording ? "background" : "open");
        },
        prepareRecorder: async () => {
          if (failAlways || steps.at(-1) === "background") throw new Error("Failed to start the recording service");
        },
        startRecorder: () => void steps.push("started"),
        releaseRecorder: async () => void steps.push("released"),
      });

    expect(await refuse("android")).toEqual({
      ok: true,
      backgroundRecording: false,
      notice:
        "Background recording could not be enabled. Keep Walkthru open until you stop recording.",
    });
    expect(steps).toEqual(["background", "released", "open", "started"]);
    const failed = {
      ok: false,
      alert: "Recording could not start. Check microphone access and try again.",
    };
    expect(await refuse("android", true)).toEqual(failed);
    steps.length = 0;
    expect(await refuse("ios")).toEqual(failed);
    expect(steps).toEqual(["background"]);
  });

  it("uses foreground-only recording when notification access cannot be checked", async () => {
    let configuredBackgroundRecording: boolean | null = null;

    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: "35",
      requestMicrophonePermission: async () => ({ granted: true }),
      chooseBackgroundRecording,
      requestNotificationPermission: async () => {
        throw new Error("native notification bridge unavailable");
      },
      configureAudioMode: async ({ allowsBackgroundRecording }) => {
        configuredBackgroundRecording = allowsBackgroundRecording;
      },
      prepareRecorder: async () => {},
      startRecorder: () => {},
    });

    expect(result).toEqual({
      ok: true,
      backgroundRecording: false,
      notice:
        "Background recording could not be enabled. Keep Walkthru open until you stop recording.",
    });
    expect(configuredBackgroundRecording).toBe(false);
  });

  it("does not expose native details when microphone access cannot be checked", async () => {
    let touchedAudio = false;

    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 35,
      requestMicrophonePermission: async () => {
        throw new Error("ExpoAudio E_PERMISSION bridge failure");
      },
      chooseBackgroundRecording,
      requestNotificationPermission: async () => {
        touchedAudio = true;
        return "granted";
      },
      configureAudioMode: async () => {
        touchedAudio = true;
      },
      prepareRecorder: async () => {
        touchedAudio = true;
      },
      startRecorder: () => {
        touchedAudio = true;
      },
    });

    expect(result).toEqual({
      ok: false,
      alert: "Microphone access could not be checked. Try again.",
    });
    expect(JSON.stringify(result)).not.toContain("ExpoAudio");
    expect(touchedAudio).toBe(false);
  });

  it("returns safe copy when audio mode setup fails", async () => {
    let preparedOrStarted = false;

    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 35,
      requestMicrophonePermission: async () => ({ granted: true }),
      chooseBackgroundRecording,
      requestNotificationPermission: async () => "granted",
      configureAudioMode: async () => {
        throw new Error("ExpoAudio setAudioModeAsync E_AUDIO_MODE");
      },
      prepareRecorder: async () => {
        preparedOrStarted = true;
      },
      startRecorder: () => {
        preparedOrStarted = true;
      },
    });

    expect(result).toEqual({
      ok: false,
      alert: "Recording could not start. Check microphone access and try again.",
    });
    expect(JSON.stringify(result)).not.toContain("ExpoAudio");
    expect(preparedOrStarted).toBe(false);
  });

  it("returns safe copy when recorder preparation fails", async () => {
    let started = false;

    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 35,
      requestMicrophonePermission: async () => ({ granted: true }),
      chooseBackgroundRecording,
      requestNotificationPermission: async () => "granted",
      configureAudioMode: async () => {},
      prepareRecorder: async () => {
        throw new Error("ExpoAudio prepareToRecordAsync native failure");
      },
      startRecorder: () => {
        started = true;
      },
    });

    expect(result).toEqual({
      ok: false,
      alert: "Recording could not start. Check microphone access and try again.",
    });
    expect(JSON.stringify(result)).not.toContain("prepareToRecordAsync");
    expect(started).toBe(false);
  });

  it("returns safe copy when recording fails to start", async () => {
    const result = await startMasterAudioRecording({
      platform: "android",
      androidApiLevel: 35,
      requestMicrophonePermission: async () => ({ granted: true }),
      chooseBackgroundRecording,
      requestNotificationPermission: async () => "granted",
      configureAudioMode: async () => {},
      prepareRecorder: async () => {},
      startRecorder: async () => {
        throw new Error("ExpoAudio recorder.record native failure");
      },
    });

    expect(result).toEqual({
      ok: false,
      alert: "Recording could not start. Check microphone access and try again.",
    });
    expect(JSON.stringify(result)).not.toContain("recorder.record");
  });
});
