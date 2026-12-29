import { createPortal } from "react-dom";
import { usePhoneLayout } from "@/lib/phone-layout";
import { DialogCloseButton } from "../dialog-close-button";
import { TOAST, TOAST_ERROR } from "../toast-look";
import { StackedToast } from "../toast-stack";
import { numberRepeatedLabels } from "@walkthrough/shared";
import type { MicLevel } from "./mic-level";
import { WalkthroughWave } from "./walkthrough-wave";
import { formatElapsed } from "./recording-toggle-model";

export function RecordingToggleView({
  isRecording,
  recordingElsewhere = false,
  onEndElsewhere,
  isPaused,
  displayedLevel,
  elapsedMs,
  isPending,
  isUploading,
  otherDevices = [],
  ownDeviceLabel = null,
  error,
  errorTone = "danger",
  onStart,
  onPause,
  onResume,
  onStop,
  onDismissError,
}: {
  isRecording: boolean;
  /** An open take another screen is making: no Start, Pause or Stop here (#596). */
  recordingElsewhere?: boolean;
  onEndElsewhere?: () => void;
  isPaused: boolean;
  displayedLevel: MicLevel;
  elapsedMs: number;
  isPending: boolean;
  isUploading: boolean;
  /** Other devices recording this walk (multi-device recording). */
  otherDevices?: readonly { recordingId: string; label: string; paused: boolean }[];
  /** This device's own label, so a device of the same kind reads "another" (#914). */
  ownDeviceLabel?: string | null;
  error: string | null;
  /** "info" for good news that still needs saying (KAL-684: kept on the device). */
  errorTone?: "danger" | "info";
  onStart: () => void;
  /** Left out where the recorder can't pause (the phone app's own recorder). */
  onPause?: () => void;
  onResume?: () => void;
  onStop: () => void;
  onDismissError?: () => void;
}) {
  const devicesText = otherDevicesText(otherDevices, isRecording, ownDeviceLabel);
  return (
    <div className="flex items-center gap-2" data-testid="recording-toggle">
      {devicesText ? (
        <span
          data-testid="other-device-recordings"
          data-tip={numberRepeatedLabels(otherDevices.map((device) => device.label)).join(", ")}
          className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]"
        >
          <span
            aria-hidden="true"
            className="inline-block h-2 w-2 rounded-full bg-[var(--destructive)] opacity-70"
          />
          <span className="phone:hidden">{devicesText.long}</span>
          <span className="desk:hidden">{devicesText.short}</span>
        </span>
      ) : null}
      {isRecording ? (
        <span
          aria-label={isPaused ? "Walkthrough paused" : "Recording"}
          data-tip={isPaused ? "Paused" : "Recording"}
          data-testid="recording-indicator"
          className={`inline-block h-2.5 w-2.5 rounded-full ${
            isPaused ? "bg-[var(--warn)]" : "animate-pulse bg-[var(--destructive)]"
          }`}
        />
      ) : null}

      {isRecording ? (
        <div
          aria-label={isPaused ? "Recording paused" : "Recording"}
          data-tip={isPaused ? "Paused" : "Recording"}
          // A phone's bar has no room for the wave: the dot and the clock
          // say the same thing there.
          className={`flex h-7 w-[92px] items-center justify-center rounded-full border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-2 transition-opacity phone:hidden ${
            isPaused ? "opacity-60" : "opacity-100"
          }`}
        >
          <WalkthroughWave level={displayedLevel} paused={isPaused} />
        </div>
      ) : null}

      {isRecording ? (
        <span
          aria-label="Elapsed recording time"
          className={`tabular-nums text-[13px] font-medium tracking-tight transition-colors ${
            isPaused ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"
          }`}
        >
          {formatElapsed(elapsedMs)}
        </span>
      ) : null}

      {recordingElsewhere ? (
        <>
          <span
            data-testid="recording-elsewhere"
            className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]"
          >
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-full bg-[var(--destructive)] opacity-70"
            />
            <span className="phone:hidden">Recording on another screen</span>
            <span className="desk:hidden">Recording elsewhere</span>
          </span>
          {onEndElsewhere ? (
            <button
              type="button"
              onClick={onEndElsewhere}
              disabled={isPending}
              className="inline-flex h-7 items-center whitespace-nowrap rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 text-[12px] font-medium text-[var(--text-secondary)] disabled:opacity-60 phone:h-11 phone:text-[13px] pointer-coarse:h-11"
            >
              End it
            </button>
          ) : null}
        </>
      ) : !isRecording ? (
        <button
          type="button"
          onClick={onStart}
          disabled={isPending || isUploading}
          aria-busy={isUploading || undefined}
          aria-label={isUploading ? "Saving the recording" : undefined}
          data-tip={isUploading ? "Saving the recording" : "Start recording"}
          data-tip-side="below"
          // Busy keeps the button's size: a spinner sits where the word was.
          className={`relative inline-flex h-7 items-center self-center rounded-[var(--kv-size-corner)] border border-[var(--accent)] bg-[var(--accent)] px-3 text-[length:var(--kv-size-tab-text)] font-medium text-[var(--on-accent)] phone:h-11 phone:px-2.5 phone:min-w-[44px] pointer-coarse:h-11 pointer-coarse:min-w-[44px] ${
            isUploading ? "cursor-progress" : "disabled:opacity-60"
          }`}
        >
          <span className={isUploading ? "invisible" : undefined}>
            {otherDevices.length > 0 ? "Start here too" : "Start"}
          </span>
          {isUploading ? (
            <span
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center"
            >
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />
            </span>
          ) : null}
        </button>
      ) : (
        <>
          {onPause && onResume ? (
            <button
              type="button"
              onClick={isPaused ? onResume : onPause}
              disabled={isPending}
              className="inline-flex h-7 items-center whitespace-nowrap rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 text-[12px] font-medium text-[var(--text-secondary)] disabled:opacity-60 phone:h-11 phone:text-[13px] pointer-coarse:h-11"
            >
              {isPaused ? "Resume" : "Pause"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onStop}
            disabled={isPending}
            aria-label="Stop Walkthrough"
            className="inline-flex h-7 items-center whitespace-nowrap rounded-md border border-[var(--danger-fill)] bg-[var(--danger-fill)] px-3 text-[12px] font-medium text-[var(--on-destructive)] disabled:opacity-60 phone:h-11 phone:text-[13px] pointer-coarse:h-11"
          >
            Stop<span className="whitespace-pre phone:hidden"> Walkthrough</span>
          </button>
        </>
      )}

      <RecordingNote error={error} errorTone={errorTone} onDismissError={onDismissError} />
    </div>
  );
}

/**
 * In the bar this line pushed every tool aside, off the screen on a phone,
 * so it is a note of its own. It goes on the body because the
 * bar scrolls and would clip it. It sits low on the screen where the
 * toasts stand, clear of the pinned tools bar, so it never covers the tool row under
 * the page bar (#691: it sat over Redo, Pan, Select and Node and
 * took their taps). Taps on its words go through to the plan; its
 * Close button puts it away. It rises on the toast time (globals.css,
 * data-toast-motion). Clear of the 44px toggles in the plan's
 * corners (#614).
 * On a computer it is a row of the one toast stack, so it and a toast never
 * cover each other.
 * The phone's bottom dock (recording-dock-control.tsx) shows it too.
 */
export function RecordingNote({
  error,
  errorTone = "danger",
  onDismissError,
}: {
  error: string | null;
  errorTone?: "danger" | "info";
  onDismissError?: () => void;
}) {
  const phone = usePhoneLayout();
  const close = onDismissError ? (
    <span className="pointer-events-auto shrink-0">
      <DialogCloseButton onClick={onDismissError} label="Close notice" touchTarget />
    </span>
  ) : null;
  if (!phone) {
    return (
      <StackedToast show={Boolean(error)}>
        <div role={errorTone === "info" ? "status" : "alert"} className={`${errorTone === "info" ? TOAST : TOAST_ERROR} viewer-editorial`}>
          <span className="min-w-0 flex-1">{error}</span>
          {close}
        </div>
      </StackedToast>
    );
  }
  if (!error || typeof document === "undefined") return null;
  return createPortal(
    <div
      role={errorTone === "info" ? "status" : "alert"}
      data-toast-motion=""
      data-recording-phone-note=""
      className={`viewer-editorial pointer-events-none fixed inset-x-[60px] bottom-[calc(env(safe-area-inset-bottom,0px)+76px)] z-[120] flex items-center gap-1 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] py-0.5 pl-3 pr-0.5 text-[12px] leading-5 shadow-[var(--shadow-float)] ${errorTone === "info" ? "text-[var(--text-secondary)]" : "text-[var(--danger-text)]"}`}
    >
      <span className="min-w-0 flex-1 py-1.5">{error}</span>
      {close}
    </div>,
    document.body,
  );
}

/**
 * "Recording on Safari on iPhone", "Also on 2 other devices". A device of the
 * same kind as this one reads "another Safari on iPhone" (#914).
 */
export function otherDevicesText(
  devices: readonly { label: string }[],
  isRecording: boolean,
  ownLabel: string | null = null,
): { long: string; short: string } | null {
  if (devices.length === 0) return null;
  const who =
    devices.length > 1
      ? `${devices.length} other devices`
      : devices[0].label === ownLabel
        ? `another ${devices[0].label}`
        : devices[0].label;
  return {
    long: isRecording ? `Also on ${who}` : `Recording on ${who}`,
    short: `+${devices.length}`,
  };
}
