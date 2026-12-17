"use client";

import { ProgressBar } from "./progress-bar";
import { DIALOG_CARD, DIALOG_SUB, DIALOG_TITLE } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";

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
    <DialogScrim
      data-testid="upload-progress-overlay"
      data-phase={phase}
      className="z-50"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`${DIALOG_CARD} max-w-[360px] p-[18px]`}>
        <h3 className={DIALOG_TITLE}>{title}</h3>
        <p className={DIALOG_SUB}>{subline}</p>
        <div className="mt-4">
          <ProgressBar percent={displayPercent} />
          <p className="mt-2 text-right text-[12px] tabular-nums text-[var(--text-muted)]">
            {Math.round(displayPercent)}%
          </p>
        </div>
      </div>
    </DialogScrim>
  );
}
