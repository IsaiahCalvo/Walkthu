"use client";

import { useRef, useState } from "react";
import { BUTTON_PRIMARY } from "@/components/upload/home/home-control-classes";
import { uploadFloorPlanToWalkthrough } from "@/lib/upload-flow";
import { useIsReadonly, useViewerMode } from "./viewer-mode";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

type WalkthroughViewerEmptyStateProps = {
  walkthroughId: string;
};

export function WalkthroughViewerEmptyState({
  walkthroughId,
}: WalkthroughViewerEmptyStateProps) {
  const readonly = useIsReadonly();
  const { editInvite } = useViewerMode();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function uploadSelectedFile(file: File) {
    setUploading(true);
    setError(null);
    const result = await uploadFloorPlanToWalkthrough({
      walkthroughId,
      floorName: "Floor 1",
      levelIndex: 0,
      file,
      onProgress: () => {},
    });
    if (!result.ok) {
      setError(result.reason);
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    window.location.assign(`/walkthroughs/${result.walkthroughId}`);
  }

  return (
    <div
      data-testid="viewer-empty-state"
      className="flex h-full min-h-[60vh] items-center justify-center px-6"
    >
      <div className="w-[420px] max-w-full rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-8 text-center">
        <div className="text-[40px]">🗺️</div>
        <h2 className="mt-3 text-[18px] font-semibold text-[var(--text-primary)]">
          This walkthrough is empty
        </h2>
        <p className="mt-2 text-[13px] text-[var(--text-muted)]">
          {readonly
            ? "It has no plan yet."
            : editInvite
              ? "Add a floor plan to get started."
              : "Add a floor plan to get started, or delete this walkthrough from Home."}
        </p>
        {readonly ? null : <div className="mt-6">
          <input
            ref={fileRef}
            type="file"
            aria-label="Choose a floor plan"
            className="sr-only"
            accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.vsdx,.pdf,.png,.jpg,.jpeg,.heic"
            disabled={uploading}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void uploadSelectedFile(file);
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className={BUTTON_PRIMARY}
          >
            <BusyLabel busy={uploading} doing="Preparing plan…">Add plan</BusyLabel>
          </button>
          {error ? (
            <p role="alert" className="mt-3 text-[12px] text-[var(--danger-text)]">
              {error}
            </p>
          ) : null}
        </div>}
      </div>
    </div>
  );
}
