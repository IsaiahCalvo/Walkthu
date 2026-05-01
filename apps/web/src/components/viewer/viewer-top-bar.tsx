"use client";

import { useState } from "react";
import { InlineTitle } from "./inline-title";
import { SavedIndicator } from "./saved-indicator";
import { ShareModal } from "./share-modal";
import { RecordingToggle } from "./recording-toggle";

type Props = {
  walkthroughId: string;
  title: string;
  formatLabel: string; // e.g. "PDF", "PNG", "JPEG", "HEIC", or "Mixed"
  floorCount: number;
  nodeCount: number;
  savedAt: number | null;
  // Phase 5 Plan 01 (AUD-01/02) — id of the active audio_recordings row
  // (ended_at IS NULL), or null if no recording is currently active. Drives
  // the Start/Stop Walkthrough toggle's initial server-rendered state.
  initialActiveRecordingId: string | null;
  onTitleSaved: (name: string, savedAtMs: number) => void;
  onTitleError: (reason: string) => void;
};

export function ViewerTopBar({
  walkthroughId,
  title,
  formatLabel,
  floorCount,
  nodeCount,
  savedAt,
  initialActiveRecordingId,
  onTitleSaved,
  onTitleError,
}: Props) {
  const [shareOpen, setShareOpen] = useState(false);
  const floorWord = floorCount === 1 ? "floor" : "floors";
  const nodeWord = nodeCount === 1 ? "node" : "nodes";

  return (
    <header
      data-testid="viewer-top-bar"
      className="flex h-[52px] items-center justify-between gap-4 border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 flex-1">
          <InlineTitle
            walkthroughId={walkthroughId}
            initialName={title}
            onSaved={onTitleSaved}
            onError={onTitleError}
          />
          <div className="text-[12px] text-[var(--text-muted)]">
            {formatLabel}
            {" · "}
            {floorCount} {floorWord}
            {" · "}
            {nodeCount} {nodeWord}
            {savedAt !== null ? (
              <>
                {" · "}
                <SavedIndicator savedAt={savedAt} />
              </>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Phase 5 Plan 01 — Start/Stop Walkthrough toggle + recording-status
            indicator (red pulsing dot when active). Owns the audio_recordings
            lifecycle row. NO audio data captured here — Phase 5 mobile owns
            byte capture (AUD-03). */}
        <RecordingToggle
          walkthroughId={walkthroughId}
          initialActiveRecordingId={initialActiveRecordingId}
        />
        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
        >
          Share
        </button>
      </div>

      <ShareModal
        walkthroughId={walkthroughId}
        open={shareOpen}
        onClose={() => setShareOpen(false)}
      />
    </header>
  );
}
