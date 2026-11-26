"use client";

import { useState } from "react";
import { formatRestoreTimeLeft } from "@walkthrough/shared";
import type { DeletedRecording } from "@/lib/deleted-recordings";

type Props = {
  deletedRecordings: DeletedRecording[];
  restoringRecordingId: string | null;
  restoreRecordingError: string | null;
  onRestoreRecording: (recordingId: string) => void;
};

/** "Recently deleted" list under the Audio tab (KAL-387). */
export function GlobalWorkspaceDeletedRecordings({
  deletedRecordings,
  restoringRecordingId,
  restoreRecordingError,
  onRestoreRecording,
}: Props) {
  const [open, setOpen] = useState(false);
  const restorable = deletedRecordings.filter((item) => item.restorable);
  if (restorable.length === 0 && !restoreRecordingError) return null;

  return (
    <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--text-muted)]"
      >
        <span>Recently deleted ({restorable.length})</span>
        <span aria-hidden>{open ? "−" : "+"}</span>
      </button>
      {restoreRecordingError ? (
        <p role="alert" className="mt-2 text-[12px] text-[var(--danger-text)]">
          {restoreRecordingError}
        </p>
      ) : null}
      {open ? (
        <ul className="mt-2 flex flex-col gap-2">
          {restorable.map((item) => (
            <li
              key={item.recordingId}
              className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-chrome)] p-2"
            >
              <div className="min-w-0 text-[12px]">
                <div className="text-[var(--text-primary)]">
                  {formatRecordingLabel(item)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {item.mode === "audio_only"
                    ? "Audio deleted, transcript kept"
                    : "Audio and transcript deleted"}
                  {" · "}
                  {formatRestoreTimeLeft(item.restorableUntil) ?? "undo ending"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRestoreRecording(item.recordingId)}
                disabled={restoringRecordingId === item.recordingId}
                className="shrink-0 rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)] enabled:hover:bg-[var(--surface-hover-strong)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {restoringRecordingId === item.recordingId ? "Restoring" : "Restore"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function formatRecordingLabel(item: DeletedRecording) {
  const started = item.startedAt ? new Date(item.startedAt) : null;
  const when =
    started && Number.isFinite(started.getTime())
      ? started.toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : "Recording";
  const minutes =
    item.durationMs && item.durationMs > 0
      ? ` · ${Math.max(1, Math.round(item.durationMs / 60000))} min`
      : "";
  return `${when}${minutes}`;
}
