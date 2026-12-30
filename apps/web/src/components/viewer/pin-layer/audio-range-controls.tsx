"use client";

// Phase 5 Plan 02 — per-node audio range marking UI.
//
// Shared between the popup Audio tab and the sidebar Audio section. Two
// affordances:
//
// 1. While `activeRecording !== null`, expose a "Mark Audio Range" toggle.
//    First click captures how far into the recording it is now (pauses left
//    out, see live-take-clock) as the open range's start_ms (held in local
//    state). Second click captures end_ms
//    and writes the range via `attachNodeAudioRangeAction`. While the
//    range is open the button reads "End Audio Range" with a small red
//    recording dot.
//
// 2. When `latestCompletedRecording` exists OR `activeRecording` exists with
//    closed ranges, render the existing `audio_ranges` rows for this pin as
//    chips: "0:42 → 1:15 ✕". Pressing the chip plays
//    that range of the recording, once it has ended. The ✕
//    soft-deletes via `deleteAudioRangeAction`.
//
// 3. A Node dropped during a recording says when ("Dropped at 3:04") and
//    plays from there once that recording has ended.
//
// 4. With none of these, show a small hint: "Start a walkthrough to attach
//    audio to this node."
//
// All meaningful state changes emit `[audio-range:*]` console seams per
// `feedback_debug_when_asking_test.md` so the next Ctrl+Shift+L dump can
// root-cause if the flow is still broken.

import { CloseIcon } from "@/components/ui/action-icons";
import { useState, useTransition } from "react";
import {
  attachNodeAudioRangeAction,
  deleteAudioRangeAction,
} from "@/app/actions/audio-actions";
import type {
  AudioRangeRecord,
  AudioRecordingRecord,
} from "@/lib/walkthroughs";
import { NodeDropMoment, type DropMoment } from "./node-drop-moment";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { recordingOffsetMs } from "../live-take-clock";
import { useViewerActiveState } from "../viewer-active-state";
import { useIsReadonly } from "../viewer-mode";
import {
  showAudioRangeLocally,
  useRecordAudioRangeHistory,
} from "./use-audio-range-history";
import { orUnreachable } from "@/lib/server-reach";

function formatMmSs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0:00";
  const totalSeconds = Math.floor(ms / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export type AudioRangeControlsProps = {
  nodeId: string;
  activeRecording: AudioRecordingRecord | null;
  latestCompletedRecording: AudioRecordingRecord | null;
  /** All audio_ranges rows for this walkthrough (pre-filtered to playback target). */
  audioRanges: ReadonlyArray<AudioRangeRecord>;
  /** False while full walkthrough audio details are still hydrating after reload (#395). */
  audioLoaded?: boolean;
  /** Where in the walkthrough's audio this Node was dropped. */
  dropMoment?: DropMoment | null;
  /** True where it stands under the Node's own Record and Upload. */
  besideRecord?: boolean;
};

export function AudioRangeControls({
  nodeId,
  activeRecording,
  latestCompletedRecording,
  audioRanges,
  audioLoaded = true,
  dropMoment = null,
  besideRecord = false,
}: AudioRangeControlsProps) {
  // Local "open range" — held in component state because a range that's open
  // but not yet ended has NO row in audio_ranges yet (we only insert on
  // close). This is a single value (per pin instance) — a node can hold at
  // most one open range at a time.
  const [openRangeStartMs, setOpenRangeStartMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const walkthroughId = useViewerActiveState().walkthroughId;
  const recordRangeHistory = useRecordAudioRangeHistory();
  const readonly = useIsReadonly();

  const recordingForRanges =
    latestCompletedRecording ?? activeRecording ?? null;
  const pinRanges = audioRanges.filter((r) => r.node_id === nodeId);

  const recordingId = activeRecording?.id;

  function handleMarkOrEnd() {
    setError(null);
    if (!activeRecording || !recordingId) return;
    const nowMs = recordingOffsetMs(activeRecording);
    if (nowMs === null) {
      setError("The recording is still starting. Try again in a moment.");
      return;
    }

    if (openRangeStartMs === null) {
      const startMs = nowMs;
      setOpenRangeStartMs(startMs);
      console.log("[audio-range:open]", { nodeId, recordingId, startMs });
      return;
    }

    const endMs = nowMs;
    const startMs = openRangeStartMs;
    console.log("[audio-range:close]", { nodeId, recordingId, startMs, endMs });
    setOpenRangeStartMs(null);
    startTransition(async () => {
      const result = await orUnreachable(attachNodeAudioRangeAction({
        recordingId,
        nodeId,
        startMs,
        endMs,
      }));
      if (result.ok) {
        const range: AudioRangeRecord = {
          id: result.rangeId,
          recording_id: recordingId,
          node_id: nodeId,
          start_ms: startMs,
          end_ms: endMs,
          duration_ms: Math.max(0, endMs - startMs),
        };
        if (walkthroughId) showAudioRangeLocally(walkthroughId, range, false);
        recordRangeHistory("create", range);
        console.log("[audio-range:saved]", {
          nodeId,
          recordingId,
          rangeId: result.rangeId,
          startMs,
          endMs,
        });
      } else {
        setError(result.reason);
        console.warn("[audio-range:save-failed]", {
          nodeId,
          recordingId,
          reason: result.reason,
        });
      }
    });
  }

  function handleDeleteRange(range: AudioRangeRecord) {
    const rangeId = range.id;
    setError(null);
    if (walkthroughId) showAudioRangeLocally(walkthroughId, range, true);
    startTransition(async () => {
      const result = await orUnreachable(deleteAudioRangeAction({ rangeId }));
      if (result.ok) {
        recordRangeHistory("delete", range);
        console.log("[audio-range:deleted]", { nodeId, rangeId });
      } else {
        if (walkthroughId) showAudioRangeLocally(walkthroughId, range, false);
        setError(result.reason);
        console.warn("[audio-range:save-failed]", {
          nodeId,
          rangeId,
          reason: result.reason,
        });
      }
    });
  }

  function handleChipClick(range: AudioRangeRecord) {
    console.log("[audio-range:chip-clicked]", {
      nodeId,
      rangeId: range.id,
      startMs: range.start_ms,
    });
    if (!walkthroughId) return;
    dispatchWalkthroughEvent("walkthrough.recording.play", {
      walkthroughId,
      recordingId: range.recording_id,
      ms: range.start_ms,
      ...(range.end_ms === null ? {} : { untilMs: range.end_ms }),
    });
  }

  const emptyWords = readonly
    ? "No walkthrough audio for this node."
    : "Start a walkthrough to attach audio to this node.";
  // In the pop-up the hint stood under Record and Upload, which work with no
  // walkthrough, and stayed there while they recorded.
  const showsEmptyWords = readonly || !besideRecord;

  // ── Empty state — no recording at all ───────────────────────────────────
  if (!activeRecording && !latestCompletedRecording && !dropMoment) {
    if (!audioLoaded) {
      return (
        <div
          role="status"
          data-testid="audio-range-controls-loading"
          className="px-1 py-1 text-[11px] text-[var(--text-secondary)]"
        >
          Loading audio…
        </div>
      );
    }
    if (!showsEmptyWords) return null;
    return (
      <div
        data-testid="audio-range-controls-empty"
        className="px-1 py-1 text-[11px] text-[var(--text-secondary)]"
      >
        {emptyWords}
      </div>
    );
  }

  return (
    <div
      data-testid="audio-range-controls"
      className="flex flex-col gap-1 px-1 py-1"
    >
      {dropMoment ? (
        <NodeDropMoment walkthroughId={walkthroughId} moment={dropMoment} />
      ) : null}

      {recordingId && !readonly ? (
        <button
          type="button"
          onClick={handleMarkOrEnd}
          data-testid="audio-range-toggle"
          className={`relative touch-hit inline-flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] phone:py-1.5 phone:text-[13px] font-medium transition-colors ${
            openRangeStartMs !== null
              ? "bg-[var(--destructive-bg)] text-[var(--danger-text)] hover:brightness-110"
              : "text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
          }`}
        >
          {openRangeStartMs !== null ? (
            <>
              <span
                aria-hidden
                className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--destructive)]"
              />
              End Audio Range
            </>
          ) : (
            "Mark Audio Range"
          )}
        </button>
      ) : null}

      {pinRanges.length > 0 && recordingForRanges ? (
        <div className="flex flex-wrap items-center gap-1" data-testid="audio-range-chips">
          {pinRanges.map((r) => (
            <span
              key={r.id}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-elev-2)] px-2 py-0.5 text-[10px] tabular-nums text-[var(--text-primary)]"
              data-testid="audio-range-chip"
            >
              <button
                type="button"
                onClick={() => handleChipClick(r)}
                // Still recording: there is no file to play yet.
                disabled={r.recording_id === recordingId}
                aria-label={`Play ${formatMmSs(r.start_ms)}${r.end_ms === null ? "" : ` to ${formatMmSs(r.end_ms)}`}`}
                className="inline-flex items-center gap-1 enabled:hover:text-[var(--accent)] pointer-coarse:min-h-11"
                data-testid="audio-range-chip-seek"
              >
                {r.recording_id === recordingId ? null : (
                  <svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor" aria-hidden>
                    <path d="M8 5v14l11-7z" />
                  </svg>
                )}
                {formatMmSs(r.start_ms)} →{" "}
                {r.end_ms === null ? "…" : formatMmSs(r.end_ms)}
              </button>
              {readonly ? null : <button
                type="button"
                aria-label="Delete range"
                onClick={() => handleDeleteRange(r)}
                data-testid="audio-range-chip-delete"
                className="inline-flex h-3.5 w-3.5 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] pointer-coarse:h-11 pointer-coarse:w-11"
              >
                <CloseIcon size={10} />
              </button>}
            </span>
          ))}
        </div>
      ) : null}

      {/* Between walks with no range on this Node, the section said nothing
          under its heading. */}
      {showsEmptyWords && !recordingId && !dropMoment && !(pinRanges.length > 0 && recordingForRanges) ? (
        <span
          data-testid="audio-range-controls-none"
          className="text-[11px] text-[var(--text-secondary)]"
        >
          {emptyWords}
        </span>
      ) : null}

      {error ? (
        <span
          role="alert"
          className="text-[10px] text-[var(--danger-text)]"
        >
          {error}
        </span>
      ) : null}
    </div>
  );
}
