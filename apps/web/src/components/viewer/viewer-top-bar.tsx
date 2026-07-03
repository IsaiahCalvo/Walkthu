"use client";

import { useState } from "react";
import { InlineTitle } from "./inline-title";
import { SavedIndicator } from "./saved-indicator";
import { ShareModal } from "./share-modal";
import { RecordingToggle } from "./recording-toggle";
import { useViewerMode } from "./viewer-mode";
import { PdfExportButton } from "./pdf-export-button";
import { formatExpiryLabel } from "@/lib/share-links";
import type {
  AnnotationRecord,
  AudioRecordingRecord,
  FloorRecord,
} from "@/lib/walkthroughs";

type Props = {
  walkthroughId: string;
  title: string;
  formatLabel: string; // e.g. "PDF", "PNG", "JPEG", "HEIC", or "Mixed"
  floorCount: number;
  nodeCount: number;
  // PDF export (owner-only): the active floor's PDF is baked with these
  // annotations into a downloadable native-annotation PDF.
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  annotationsByPage: Record<string, AnnotationRecord[]>;
  savedAt: number | null;
  activeRecordingId: string | null;
  activeRecordingPausedAt: string | null;
  onActiveRecordingChange: (recordingId: string | null) => void;
  onActiveRecordingPausedChange: (paused: boolean) => void;
  onRecordingCompleted?: (record: AudioRecordingRecord) => void;
  onTitleSaved: (name: string, savedAtMs: number) => void;
  onTitleError: (reason: string) => void;
};

export function ViewerTopBar({
  walkthroughId,
  title,
  formatLabel,
  floorCount,
  nodeCount,
  floors,
  activeFloorId,
  annotationsByPage,
  savedAt,
  activeRecordingId,
  activeRecordingPausedAt,
  onActiveRecordingChange,
  onActiveRecordingPausedChange,
  onRecordingCompleted,
  onTitleSaved,
  onTitleError,
}: Props) {
  const [shareOpen, setShareOpen] = useState(false);
  const { mode, shareCreatedAt, shareExpiresAt } = useViewerMode();
  const isReadonly = mode === "readonly";
  const floorWord = floorCount === 1 ? "floor" : "floors";
  const nodeWord = nodeCount === 1 ? "node" : "nodes";

  return (
    <header
      data-testid="viewer-top-bar"
      className="flex h-[52px] items-center justify-between gap-4 border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 flex-1">
          {isReadonly ? (
            <div
              data-testid="viewer-top-bar-title-readonly"
              className="truncate text-[15px] font-semibold text-[var(--text-primary)]"
              title={title}
            >
              {title}
            </div>
          ) : (
            <InlineTitle
              walkthroughId={walkthroughId}
              initialName={title}
              onSaved={onTitleSaved}
              onError={onTitleError}
            />
          )}
          <div className="text-[12px] text-[var(--text-muted)]">
            {formatLabel}
            {" · "}
            {floorCount} {floorWord}
            {" · "}
            {nodeCount} {nodeWord}
            {savedAt !== null && !isReadonly ? (
              <>
                {" · "}
                <SavedIndicator savedAt={savedAt} />
              </>
            ) : null}
          </div>
        </div>
      </div>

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
          {/* Phase 5 Plan 01 — Start/Stop Walkthrough toggle + recording-status
              indicator (red pulsing dot when active). Hidden in readonly mode. */}
          <RecordingToggle
            walkthroughId={walkthroughId}
            activeRecordingId={activeRecordingId}
            activeRecordingPausedAt={activeRecordingPausedAt}
            onActiveRecordingChange={onActiveRecordingChange}
            onActiveRecordingPausedChange={onActiveRecordingPausedChange}
            onRecordingCompleted={onRecordingCompleted}
          />
          <PdfExportButton
            floors={floors}
            activeFloorId={activeFloorId}
            annotationsByPage={annotationsByPage}
            title={title}
          />
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
          >
            Share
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
    </header>
  );
}
