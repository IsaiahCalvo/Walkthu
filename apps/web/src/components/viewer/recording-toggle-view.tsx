import { createPortal } from "react-dom";
import { DialogCloseButton } from "../dialog-close-button";
import { numberRepeatedLabels } from "@walkthrough/shared";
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
  displayedLevel: number;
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
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onDismissError?: () => void;
}) {
  const devicesText = otherDevicesText(otherDevices, isRecording, ownDeviceLabel);
  return (
    <div className="flex items-center gap-2" data-testid="recording-toggle">
      {devicesText ? (
        <span
          data-testid="other-device-recordings"
          title={numberRepeatedLabels(otherDevices.map((device) => device.label)).join(", ")}
          className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]"
        >
          <span
            aria-hidden="true"
            className="inline-block h-2 w-2 rounded-full bg-[var(--destructive)] opacity-70"
          />
          <span className="max-sm:hidden">{devicesText.long}</span>
          <span className="sm:hidden">{devicesText.short}</span>
        </span>
      ) : null}
      {isRecording ? (
        <span
          aria-label={isPaused ? "Walkthrough paused" : "Recording"}
          title={isPaused ? "Paused" : "Recording"}
          data-testid="recording-indicator"
          className={`inline-block h-2.5 w-2.5 rounded-full ${
            isPaused ? "bg-[var(--warn)]" : "animate-pulse bg-[var(--destructive)]"
          }`}
        />
      ) : null}

      {isRecording ? (
        <div
          aria-label={isPaused ? "Recording paused" : "Recording"}
          title={isPaused ? "Paused" : "Recording"}
          // A phone's bar has no room for the wave: the dot and the clock
          // say the same thing there.
          className={`flex h-8 w-[92px] items-center justify-center rounded-full border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-2 transition-opacity max-sm:hidden ${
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
            <span className="max-sm:hidden">Recording on another screen</span>
            <span className="sm:hidden">Recording elsewhere</span>
          </span>
          {onEndElsewhere ? (
            <button
              type="button"
              onClick={onEndElsewhere}
              disabled={isPending}
              className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] disabled:opacity-60 max-sm:min-h-[44px] pointer-coarse:min-h-[44px]"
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
          // Busy keeps the button's size: a spinner sits where the word was.
          className={`relative inline-flex h-7 items-center self-center rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 text-[12px] font-medium text-[var(--on-accent)] max-sm:h-11 max-sm:px-2.5 max-sm:min-w-[44px] pointer-coarse:h-11 pointer-coarse:min-w-[44px] ${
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
          <button
            type="button"
            onClick={isPaused ? onResume : onPause}
            disabled={isPending}
            className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] disabled:opacity-60 max-sm:min-h-[44px] pointer-coarse:min-h-[44px]"
          >
            {isPaused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            onClick={onStop}
            disabled={isPending}
            aria-label="Stop Walkthrough"
            className="rounded-md border border-[var(--danger-fill)] bg-[var(--danger-fill)] px-3 py-1.5 text-[13px] font-medium text-[var(--on-destructive)] disabled:opacity-60 max-sm:min-h-[44px] pointer-coarse:min-h-[44px]"
          >
            Stop<span className="max-sm:hidden"> Walkthrough</span>
          </button>
        </>
      )}

      {error ? (
        <span
          role={errorTone === "info" ? "status" : "alert"}
          className={`text-[12px] max-sm:hidden ${errorTone === "info" ? "text-[var(--text-secondary)]" : "text-[var(--danger-text)]"}`}
        >
          {error}
        </span>
      ) : null}
      {/* In the bar on a phone this line pushed every tool off screen,
          so there it is a note of its own. It goes on the body because the
          bar scrolls and would clip it. It sits low on the screen where the
          toasts stand, clear of the pinned tools bar, so it never covers the tool row under
          the page bar (#691: it sat over Redo, Pan, Select and Node and
          took their taps). Taps on its words go through to the plan; its
          Close button puts it away. It rises on the toast time (globals.css,
          data-toast-motion). Clear of the 44px toggles in the plan's
          corners (#614). */}
      {error && typeof document !== "undefined"
        ? createPortal(
            <div
              role={errorTone === "info" ? "status" : "alert"}
              data-toast-motion=""
              data-recording-phone-note=""
              className={`viewer-editorial pointer-events-none fixed inset-x-[60px] bottom-[calc(env(safe-area-inset-bottom,0px)+76px)] z-[120] flex items-center gap-1 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] py-0.5 pl-3 pr-0.5 text-[12px] leading-5 shadow-[0_12px_30px_rgba(0,0,0,0.55)] sm:hidden ${errorTone === "info" ? "text-[var(--text-secondary)]" : "text-[var(--danger-text)]"}`}
            >
              <span className="min-w-0 flex-1 py-1.5">{error}</span>
              {onDismissError ? (
                <span className="pointer-events-auto shrink-0">
                  <DialogCloseButton onClick={onDismissError} label="Close notice" touchTarget />
                </span>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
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
