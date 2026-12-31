"use client";

import { FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import { transcriptCueTimesAreGuessed, type TranscriptCue } from "@walkthrough/shared";
import { formatCueTime } from "./global-workspace-model";

/** Who spoke and when, on a line of its own over the words. */
const LINE_HEAD = "flex gap-2 text-[11px] leading-4 text-[var(--text-muted)]";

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
  // Lines with no real times show none, and don't jump the recording (#793).
  const timed = !transcriptCueTimesAreGuessed(cues);
  const activeIndex = timed
    ? cues.findIndex((cue) => currentMs >= cue.startMs && currentMs < cue.endMs)
    : -1;

  if (editing) {
    return (
      <div className="grid gap-2">
        {cues.map((cue, index) => (
          <div key={`${cue.startMs}-${index}`} className="grid gap-1">
            {timed || cue.speaker ? (
              <div className="text-[11px] tabular-nums text-[var(--text-muted)]">
                {[
                  timed ? `${formatCueTime(cue.startMs)} - ${formatCueTime(cue.endMs)}` : null,
                  cue.speaker,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            ) : null}
            <textarea
              aria-label={`Line ${index + 1}`}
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

  if (!timed) {
    return (
      <div data-selectable className="grid gap-1.5 text-[13px] leading-5 text-[var(--text-primary)]">
        {cues.map((cue, index) => (
          <p key={`${cue.startMs}-${index}`} className="py-1">
            {cue.speaker ? <span className={LINE_HEAD}>{cue.speaker} </span> : null}
            {cue.text}
          </p>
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
          aria-current={index === activeIndex ? "true" : undefined}
          // The line being played wears the tint, not solid coral: it stays
          // as easy to read as the rest.
          className={`-mx-2 rounded-md px-2 py-1 text-left transition-colors ${
            index === activeIndex ? "bg-[var(--accent-bg)]" : "hover:bg-[var(--bg-elev-2)]"
          }`}
        >
          <span className={LINE_HEAD}>
            {cue.speaker ? <span className="font-semibold">{cue.speaker} </span> : null}
            <span className="tabular-nums">{formatCueTime(cue.startMs)} </span>
          </span>
          {cue.text}
        </button>
      ))}
    </div>
  );
}
