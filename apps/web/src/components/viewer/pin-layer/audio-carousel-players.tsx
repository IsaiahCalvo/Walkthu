import { useEffect, useMemo, useRef, useState } from "react";
import { useBackLayer } from "@/lib/back-layer";
import type { MediaRecord } from "@/lib/walkthroughs";
import { readMicLevel, type MicLevel } from "../mic-level";
import { WalkthroughWave } from "../walkthrough-wave";
import { formatDuration } from "./audio-recorder";
import {
  deterministicEnvelope,
  WAVE_BARS,
} from "./audio-carousel-model";
import { WalkthroughAudioPlayer } from "../walkthrough-audio-player";
import type { PendingMediaUpload } from "./pin-state";
import { WalkthroughSessionBadge } from "./walkthrough-session-badge";
import { dropSteadyMediaLink, steadyMediaLink } from "./steady-media-link";

export function UploadingPlayer() {
  const barAmps = useMemo(() => deterministicEnvelope("uploading-recording", WAVE_BARS), []);
  return (
    <div
      className="relative -my-1 flex flex-col gap-1 px-1 py-0"
      data-testid="audio-uploading-slide"
    >
      <div className="flex h-5 items-center justify-end">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden />
      </div>
      <div className="flex items-center gap-1">
        <span className="min-w-[31px] text-[11px] tabular-nums text-[var(--text-secondary)]">
          --:--
        </span>
        <div
          className="flex h-7 flex-1 items-center gap-[2px]"
          data-testid="audio-uploading-waveform"
        >
          {barAmps.map((amp, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="flex-1 animate-pulse rounded-sm bg-[var(--accent)]"
              style={{
                height: `${Math.max(4, amp * 28)}px`,
                opacity: 0.22 + ((i % 5) / 10),
              }}
            />
          ))}
        </div>
        <span className="min-w-[31px] text-right text-[11px] tabular-nums text-[var(--text-secondary)]">
          --:--
        </span>
      </div>
      <div className="relative flex h-7 items-center justify-center phone:h-11 pointer-coarse:h-11 text-[11px] text-[var(--text-secondary)]">
        Uploading recording
      </div>
    </div>
  );
}

export function RecordingPlayer({
  elapsedMs,
  level,
  paused,
  onPauseToggle,
}: {
  elapsedMs: number;
  level: MicLevel;
  paused: boolean;
  onPauseToggle?: () => void;
}) {
  const meterRef = useRef<HTMLDivElement>(null);
  // Said on each draw of the clock, 4 times a second; the wave follows every frame.
  useEffect(() => {
    meterRef.current?.setAttribute("aria-valuenow", String(Math.round(readMicLevel(level) * 100)));
  }, [elapsedMs, level]);
  return (
    <div
      className="relative -my-1 flex flex-col gap-1 px-1 py-0"
      data-testid="audio-recording-slide"
    >
      <div className="flex h-5 items-center justify-end">
        <span
          className={`h-2 w-2 rounded-full bg-[var(--destructive)] ${paused ? "" : "animate-pulse"}`}
          aria-hidden
        />
      </div>
      <div className="flex items-center gap-1">
        <span className="min-w-[31px] text-[11px] tabular-nums text-[var(--text-secondary)]">
          {formatDuration(elapsedMs)}
        </span>
        <div
          ref={meterRef}
          role="meter"
          aria-label="Recording microphone level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
          className="flex h-7 min-w-0 flex-1 items-center"
          data-testid="audio-recording-waveform"
        >
          <WalkthroughWave level={paused ? 0 : level} paused={paused} width={160} height={24} />
        </div>
        <span className="min-w-[31px] text-right text-[11px] tabular-nums text-[var(--text-secondary)]">
          {paused ? "PAUSED" : "REC"}
        </span>
      </div>
      <div className="relative flex h-7 items-center justify-center phone:h-11 pointer-coarse:h-11">
        <button
          type="button"
          onClick={onPauseToggle}
          disabled={!onPauseToggle}
          aria-label={paused ? "Resume recording" : "Pause recording"}
          className="rounded px-2 py-0.5 phone:min-h-11 phone:px-4 pointer-coarse:min-h-11 pointer-coarse:px-4 text-[11px] text-[var(--text-primary)] enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-not-allowed disabled:opacity-40"
          data-testid="audio-recording-pause-toggle"
        >
          {paused ? "Resume" : "Pause"}
        </button>
      </div>
    </div>
  );
}

export function AudioPlayer({
  item,
  onDelete,
  onSourceUnavailable,
}: {
  item: MediaRecord;
  onDelete?: () => void;
  onSourceUnavailable?: () => void;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  useBackLayer(confirmId !== null, () => setConfirmId(null));
  // A recording that isn't saved yet has no path, and its own link lasts.
  const saved = Boolean(item.storage_path);
  const atMs = useRef(0);
  const [seek, setSeek] = useState<{ ms: number } | null>(null);
  return (
    <div className="relative">
      <WalkthroughAudioPlayer
        src={(saved ? steadyMediaLink(item) : item.signedUrl) ?? ""}
        seedKey={item.id}
        barCount={WAVE_BARS}
        onTimeUpdateMs={(ms) => { atMs.current = ms; }}
        seekRequest={seek}
        onSourceUnavailable={() => {
          // The kept link ran out: the newest takes over, at the same second.
          if (saved && dropSteadyMediaLink(item)) setSeek({ ms: atMs.current });
          else onSourceUnavailable?.();
        }}
        header={
          // On touch the 44px cross reaches down over the end of the wave, so
          // its row takes no more height and Play stays in a short pop-up.
          <div className="relative z-[1] flex min-h-5 items-center justify-end phone:-mb-7 pointer-coarse:-mb-7">
            <WalkthroughSessionBadge startedAt={item.createdDuringRecordingStartedAt} className="mr-auto" />
            {onDelete ? (
              <button
                type="button"
                aria-label="Remove audio"
                title="Remove audio"
                onClick={() => setConfirmId(item.id)}
                className="inline-flex size-5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] phone:size-11 pointer-coarse:size-11"
                data-testid="audio-delete"
              >
                &times;
              </button>
            ) : null}
          </div>
        }
      />
      {onDelete && confirmId === item.id && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete audio confirmation"
          className="absolute inset-0 z-10 flex flex-col justify-center gap-3 rounded-md bg-[var(--surface-card)] px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.35)]"
          data-testid="audio-delete-confirm"
        >
          <p className="m-0 text-center text-[13px] font-medium text-[var(--text-primary)]">
            Delete this audio?
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmId(null)}
              className="rounded px-3 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmId(null);
                onDelete();
              }}
              className="rounded bg-[var(--danger-fill)] px-3 py-1 text-[11px] font-medium text-[var(--on-destructive)]"
              data-testid="audio-delete-confirm-button"
            >
              Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A clip that is only on this device: it plays from here and says so, as a waiting photo does. */
export function WaitingAudioPlayer({
  entry,
  onRetry,
  onRemove,
}: {
  entry: PendingMediaUpload;
  onRetry?: (localId: string) => void;
  onRemove?: (localId: string) => void;
}) {
  const { file, localId, status } = entry;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return (
    <div data-testid="audio-waiting-slide" data-upload-status={status}>
      <AudioPlayer
        key={url ?? "none"}
        item={{
          id: localId,
          kind: "audio",
          node_id: null,
          captured_at_ms: 0,
          storage_path: "",
          signedUrl: url,
        }}
        onDelete={onRemove && status !== "uploading" ? () => onRemove(localId) : undefined}
      />
      <div className="mt-1 flex items-center justify-center gap-1 text-center text-[10px] leading-tight">
        {status === "error" ? (
          <>
            <span role="alert" className="text-[11px] text-[var(--danger-text)]">
              {entry.error ?? "Upload failed"}
            </span>
            {onRetry ? (
              <button
                type="button"
                onClick={() => onRetry(localId)}
                className="rounded bg-[var(--accent)] px-2 py-0.5 text-[10px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-pressed)]"
              >
                Try again
              </button>
            ) : null}
          </>
        ) : (
          <span className="text-[var(--text-secondary)]">
            {status === "uploading" ? "Uploading audio…" : "Waiting to upload"}
          </span>
        )}
      </div>
    </div>
  );
}
