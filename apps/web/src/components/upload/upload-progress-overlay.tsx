"use client";

import { ProgressBar } from "./progress-bar";

type OverlayProps = {
  derivedName: string;
  percent: number;
  phase: "uploading" | "opening";
};

export function UploadProgressOverlay({
  derivedName,
  percent,
  phase,
}: OverlayProps) {
  const title =
    phase === "uploading"
      ? `Uploading "${derivedName}"`
      : `Opening walkthrough…`;
  const subline =
    phase === "uploading"
      ? "Preserving original. You can rename later."
      : "Loading floor plan in viewer.";
  const displayPercent = phase === "opening" ? 100 : percent;

  return (
    <div
      data-testid="upload-progress-overlay"
      data-phase={phase}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(15,17,21,0.9)] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-[360px] rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 text-[var(--text-primary)]">
        <div className="text-[36px] text-center">📄</div>
        <h3 className="mt-3 text-[15px] font-semibold text-center">{title}</h3>
        <p className="mt-1 text-[12px] text-[var(--text-muted)] text-center">
          {subline}
        </p>
        <div className="mt-4">
          <ProgressBar percent={displayPercent} />
          <p className="mt-2 text-right text-[12px] text-[var(--text-muted)]">
            {Math.round(displayPercent)}%
          </p>
        </div>
      </div>
    </div>
  );
}
