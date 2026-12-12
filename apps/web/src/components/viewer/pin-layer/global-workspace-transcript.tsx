"use client";

import { FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import type { TranscriptCue } from "@walkthrough/shared";
import { formatCueTime } from "./global-workspace-model";

export function TimedTranscript({
  cues,
  currentMs,
  editing,
  onChange,
  onSeek,
}: {
  cues: TranscriptCue[];
  currentMs: number;
  editing: boolean;
  onChange: (cues: TranscriptCue[]) => void;
  /** Move playback to a line's start when it is clicked. */
  onSeek?: (ms: number) => void;
}) {
  const activeIndex = cues.findIndex(
    (cue) => currentMs >= cue.startMs && currentMs < cue.endMs,
  );

  if (editing) {
    return (
      <div className="grid gap-2">
        {cues.map((cue, index) => (
          <div key={`${cue.startMs}-${index}`} className="grid gap-1">
            <div className="text-[10px] tabular-nums text-[var(--text-muted)]">
              {formatCueTime(cue.startMs)} - {formatCueTime(cue.endMs)}
              {cue.speaker ? ` · ${cue.speaker}` : ""}
            </div>
            <textarea
              value={cue.text}
              onChange={(event) => {
                const next = cues.slice();
                next[index] = { ...cue, text: event.target.value };
                onChange(next);
              }}
              className={`min-h-[58px] resize-y rounded-md border border-[var(--border-2)] bg-[var(--bg-chrome)] px-2 py-1.5 text-[13px] leading-5 text-[var(--text-primary)] outline-none ${FIELD_FOCUS}`}
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div data-selectable className="grid gap-1.5 text-[13px] leading-5 text-[var(--text-primary)]">
      {cues.map((cue, index) => (
        <button
          key={`${cue.startMs}-${index}`}
          type="button"
          onClick={onSeek ? () => onSeek(cue.startMs) : undefined}
          className={`rounded-md px-2 py-1 text-left transition-colors ${
            index === activeIndex
              ? "bg-[var(--accent)] text-[var(--on-accent)]"
              : "hover:bg-[var(--bg-elev-2)]"
          }`}
        >
          <span className="mr-2 text-[10px] tabular-nums opacity-70">
            {formatCueTime(cue.startMs)}
          </span>
          {cue.speaker ? (
            <>
              {" "}
              <span className="mr-2 text-[10px] font-medium opacity-80">
                {cue.speaker}
              </span>{" "}
            </>
          ) : null}
          {cue.text}
        </button>
      ))}
    </div>
  );
}
