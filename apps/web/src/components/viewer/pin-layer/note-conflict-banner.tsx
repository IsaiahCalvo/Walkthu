"use client";

import {
  extractNotePreviewText,
  type NoteConflictState,
} from "./note-conflict-store";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

export type NoteConflictBannerProps = {
  conflict: NoteConflictState;
  busy?: boolean;
  error?: string | null;
  density?: "full" | "compact";
  onKeepBoth: () => void;
  onSaveMyDraft: () => void;
  onDiscardMyDraft: () => void;
};

export function NoteConflictBanner({
  conflict,
  busy = false,
  error = null,
  density = "full",
  onKeepBoth,
  onSaveMyDraft,
  onDiscardMyDraft,
}: NoteConflictBannerProps) {
  const serverPreview = extractNotePreviewText(conflict.serverText);
  const compact = density === "compact";

  return (
    <div
      role="alert"
      data-testid="note-conflict-banner"
      className={`rounded-md border border-[var(--warn)] bg-[var(--bg-elev-2)] ${
        compact ? "mb-2 p-2 text-[11px]" : "mb-3 p-3 text-[12px]"
      }`}
    >
      <div className="font-medium text-[var(--warn)]">
        Notes updated in another session
      </div>
      <p className="mt-1 leading-4 text-[var(--text-secondary)]">
        Your offline draft below wasn’t saved over the newer note. Both versions
        are kept so you can merge them.
      </p>

      <div className="mt-2 rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-2">
        <div className="text-[12px] font-semibold text-[var(--text-muted)]">
          Newer saved note
        </div>
        <div
          data-testid="note-conflict-server-text"
          className={`mt-1 whitespace-pre-wrap break-words text-[var(--text-primary)] ${
            compact ? "max-h-[56px] overflow-y-auto" : "max-h-[140px] overflow-y-auto"
          }`}
        >
          {serverPreview || "(Empty note)"}
        </div>
      </div>

      {error ? (
        <p
          role="status"
          data-testid="note-conflict-error"
          className="mt-1.5 text-[11px] text-[var(--danger-text)]"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={onKeepBoth}
          className="rounded bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <BusyLabel busy={busy} doing="Saving…">Keep both</BusyLabel>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onSaveMyDraft}
          className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Save my draft
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDiscardMyDraft}
          className="rounded px-2 py-1 text-[11px] font-medium text-[var(--danger-text)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Discard my draft
        </button>
      </div>
    </div>
  );
}
