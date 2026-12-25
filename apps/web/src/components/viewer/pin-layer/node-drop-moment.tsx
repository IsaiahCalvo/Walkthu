"use client";

import { formatClock } from "@/lib/node-list-export";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { AudioRecordingRecord, NodeRecord } from "@/lib/walkthroughs";

/** Where in the walkthrough's audio this Node was dropped. */
export type DropMoment = {
  recordingId: string;
  atMs: number;
  /** False while that recording is still running: there is no file to play yet. */
  playable: boolean;
};

/** Null when the Node was dropped outside a recording, or that recording is gone. */
export function dropMomentOf(
  node: Pick<NodeRecord, "created_during_recording_id" | "droppedAtMs"> | null | undefined,
  recordings: ReadonlyArray<Pick<AudioRecordingRecord, "id" | "ended_at">>,
  activeRecordingId: string | null,
): DropMoment | null {
  const recordingId = node?.created_during_recording_id;
  const atMs = node?.droppedAtMs;
  if (!recordingId || atMs == null) return null;
  if (recordingId === activeRecordingId) return { recordingId, atMs, playable: false };
  const recording = recordings.find((item) => item.id === recordingId);
  return recording ? { recordingId, atMs, playable: recording.ended_at !== null } : null;
}

export function NodeDropMoment({
  walkthroughId,
  moment,
}: {
  walkthroughId: string | null | undefined;
  moment: DropMoment;
}) {
  const words = `Dropped at ${formatClock(moment.atMs)}`;
  if (!moment.playable || !walkthroughId) {
    return (
      <span
        data-testid="node-drop-moment"
        className="text-[11px] tabular-nums text-[var(--text-secondary)]"
      >
        {words}
      </span>
    );
  }
  return (
    <button
      type="button"
      data-testid="node-drop-moment"
      aria-label={`${words}. Play from here`}
      onClick={() =>
        dispatchWalkthroughEvent("walkthrough.recording.play", {
          walkthroughId,
          recordingId: moment.recordingId,
          ms: moment.atMs,
        })
      }
      className="inline-flex items-center gap-1.5 self-start rounded px-2 py-1 text-[11px] tabular-nums text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)] pointer-coarse:min-h-11"
    >
      <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden>
        <path d="M8 5v14l11-7z" />
      </svg>
      {words}
    </button>
  );
}
