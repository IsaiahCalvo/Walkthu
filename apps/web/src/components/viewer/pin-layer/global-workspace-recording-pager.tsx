"use client";

import { formatDate } from "./global-workspace-model";

export function GlobalWorkspaceRecordingPager({
  recordingIndex,
  recordingCount,
  startedAt,
  previousAriaLabel,
  nextAriaLabel,
  onPrevious,
  onNext,
}: {
  recordingIndex: number;
  recordingCount: number;
  startedAt: string | null | undefined;
  previousAriaLabel: string;
  nextAriaLabel: string;
  onPrevious: () => void;
  onNext: () => void;
}) {
  // One recording has nothing to page to: its date is all there is to say.
  if (recordingCount <= 1) {
    return (
      <div className="truncate rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-2 text-center text-[12px] font-medium text-[var(--text-primary)]">
        {formatDate(startedAt)}
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-2 py-1.5">
      <button
        type="button"
        aria-label={previousAriaLabel}
        disabled={recordingIndex <= 0}
        onClick={onPrevious}
        className="relative grid h-7 w-7 place-items-center rounded-md pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-[''] text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-not-allowed disabled:opacity-30"
      >
        <PagerChevron d="m15 6-6 6 6 6" />
      </button>
      <div className="min-w-0 text-center">
        <div className="truncate text-[12px] font-medium text-[var(--text-primary)]">
          {formatDate(startedAt)}
        </div>
        <div className="text-[11px] text-[var(--text-muted)]">
          {Math.min(recordingIndex + 1, recordingCount)} / {recordingCount}
        </div>
      </div>
      <button
        type="button"
        aria-label={nextAriaLabel}
        disabled={recordingIndex >= recordingCount - 1}
        onClick={onNext}
        className="relative grid h-7 w-7 place-items-center rounded-md pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-[''] text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-not-allowed disabled:opacity-30"
      >
        <PagerChevron d="m9 6 6 6-6 6" />
      </button>
    </div>
  );
}

function PagerChevron({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
