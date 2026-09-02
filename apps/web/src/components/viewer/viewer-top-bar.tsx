"use client";

import { useState } from "react";
import { ShareModal } from "./share-modal";
import { RecordingToggle } from "./recording-toggle";
import { useViewerMode } from "./viewer-mode";
import { formatExpiryLabel } from "@/lib/share-links";
import type { AudioRecordingRecord, FloorRecord } from "@/lib/walkthroughs";
import { PdfExportButton } from "./pdf-export-button";

type Props = {
  walkthroughId: string;
  title: string;
  activeRecordingId: string | null;
  activeRecordingPausedAt: string | null;
  onActiveRecordingChange: (recordingId: string | null) => void;
  onActiveRecordingPausedChange: (paused: boolean) => void;
  onRecordingCompleted?: (record: AudioRecordingRecord) => void;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
};

export function ViewerTopBar({
  walkthroughId,
  title,
  activeRecordingId,
  activeRecordingPausedAt,
  onActiveRecordingChange,
  onActiveRecordingPausedChange,
  onRecordingCompleted,
  floors,
  activeFloorId,
}: Props) {
  const [shareOpen, setShareOpen] = useState(false);
  const { mode, shareCreatedAt, shareExpiresAt } = useViewerMode();
  const isReadonly = mode === "readonly";
  return (
    <div
      data-testid="viewer-top-bar"
      className="flex min-w-max items-center justify-end gap-2"
    >
      <span className="sr-only">{title}</span>

      {isReadonly ? (
        <div
          data-testid="viewer-readonly-banner"
          className="flex items-center gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <span>
            Read-only share view
            {shareCreatedAt
              ? ` — created ${new Date(shareCreatedAt).toLocaleDateString()}`
              : ""}
            {shareExpiresAt !== undefined
              ? `, ${formatExpiryLabel(shareExpiresAt ?? null).toLowerCase()}`
              : ""}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <RecordingToggle
            walkthroughId={walkthroughId}
            activeRecordingId={activeRecordingId}
            activeRecordingPausedAt={activeRecordingPausedAt}
            onActiveRecordingChange={onActiveRecordingChange}
            onActiveRecordingPausedChange={onActiveRecordingPausedChange}
            onRecordingCompleted={onRecordingCompleted}
          />
          <PdfExportButton
            walkthroughId={walkthroughId}
            floors={floors}
            activeFloorId={activeFloorId}
            title={title}
            compact
          />
          <button
            type="button"
            aria-label="Share"
            title="Share"
            onClick={() => setShareOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
            </svg>
          </button>
        </div>
      )}

      {isReadonly ? null : (
        <ShareModal
          walkthroughId={walkthroughId}
          open={shareOpen}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}
