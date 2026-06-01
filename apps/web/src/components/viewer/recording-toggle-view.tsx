import { WalkthroughWave } from "./walkthrough-wave";
import { formatElapsed } from "./recording-toggle-model";

export function RecordingToggleView({
  isRecording,
  isPaused,
  displayedLevel,
  elapsedMs,
  isPending,
  isUploading,
  error,
  onStart,
  onPause,
  onResume,
  onStop,
}: {
  isRecording: boolean;
  isPaused: boolean;
  displayedLevel: number;
  elapsedMs: number;
  isPending: boolean;
  isUploading: boolean;
  error: string | null;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}) {
  return (
    <div className="flex items-center gap-2" data-testid="recording-toggle">
      {isRecording ? (
        <span
          aria-label={isPaused ? "Walkthrough paused" : "Recording"}
          title={isPaused ? "Paused" : "Recording"}
          data-testid="recording-indicator"
          className={`inline-block h-2.5 w-2.5 rounded-full ${
            isPaused ? "bg-amber-400" : "animate-pulse bg-red-500"
          }`}
        />
      ) : null}

      {isRecording ? (
        <div
          aria-label={isPaused ? "Recording paused" : "Recording"}
          title={isPaused ? "Paused" : "Recording"}
          className={`flex h-8 w-[92px] items-center justify-center rounded-full border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-2 transition-opacity ${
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

      {!isRecording ? (
        <button
          type="button"
          onClick={onStart}
          disabled={isPending || isUploading}
          className="rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-1.5 text-[13px] font-medium text-white transition-colors hover:opacity-90 disabled:opacity-60"
        >
          {isUploading ? "Saving…" : "Start"}
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={isPaused ? onResume : onPause}
            disabled={isPending}
            className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elev-2)] disabled:opacity-60"
          >
            {isPaused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            onClick={onStop}
            disabled={isPending}
            className="rounded-md border border-red-500 bg-red-500 px-3 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-60"
          >
            Stop Walkthrough
          </button>
        </>
      )}

      {error ? (
        <span
          role="alert"
          className="text-[12px] text-[var(--destructive,#dc2626)]"
        >
          {error}
        </span>
      ) : null}
    </div>
  );
}
