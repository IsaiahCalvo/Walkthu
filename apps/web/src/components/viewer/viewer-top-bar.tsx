"use client";

import { useState } from "react";
import { InlineTitle } from "./inline-title";
import { SavedIndicator } from "./saved-indicator";
import { ShareModal } from "./share-modal";

type Props = {
  walkthroughId: string;
  title: string;
  formatLabel: string; // e.g. "PDF", "PNG", "JPEG", "HEIC", or "Mixed"
  floorCount: number;
  nodeCount: number;
  savedAt: number | null;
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
        {/* Recording dot HIDDEN per D-14 — no placeholder element ships in Phase 2.
            Phase 5 will add <RecordingIndicator /> here with real recording state. */}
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
